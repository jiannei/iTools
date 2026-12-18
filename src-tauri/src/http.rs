use reqwest::{header, redirect, Client, Method, Url};
use std::{sync::Mutex, time::Duration};
use tokio::sync::oneshot;

const LIMIT: usize = 5 * 1024 * 1024;

#[derive(serde::Deserialize)]
pub struct Request {
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: String,
}

#[derive(Debug, serde::Serialize)]
pub struct Response {
    status: u16,
    headers: Vec<(String, String)>,
    body: String,
    bytes: usize,
}

// Only one HTTP workspace is open at a time. A late cancellation must not
// affect a newer request.
#[derive(Default)]
pub struct Pending(Mutex<Option<(String, oneshot::Sender<()>)>>);

#[tauri::command]
pub fn cancel_http(id: String, pending: tauri::State<'_, Pending>) {
    let mut slot = pending.0.lock().unwrap();
    if slot.as_ref().is_some_and(|(key, _)| *key == id) {
        if let Some((_, cancel)) = slot.take() {
            let _ = cancel.send(());
        }
    }
}

#[tauri::command]
pub async fn send_http(
    id: String,
    request: Request,
    pending: tauri::State<'_, Pending>,
) -> Result<Response, String> {
    let (tx, rx) = oneshot::channel();
    *pending.0.lock().unwrap() = Some((id.clone(), tx));
    let result = tokio::select! {
        _ = rx => Err("已取消请求".into()),
        result = execute(request) => result,
    };
    let mut slot = pending.0.lock().unwrap();
    if slot.as_ref().is_some_and(|(key, _)| *key == id) {
        *slot = None;
    }
    result
}

fn explain(err: reqwest::Error) -> String {
    if err.is_timeout() {
        "请求超时（30 秒）".into()
    } else if err.is_connect() {
        "连接失败，请检查地址、网络和 HTTPS 证书".into()
    } else {
        err.without_url().to_string()
    }
}

async fn execute(input: Request) -> Result<Response, String> {
    let url = Url::parse(&input.url).map_err(|_| "请求地址无效")?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("仅支持不含账号密码的 HTTP(S) 地址".into());
    }
    let method: Method = input.method.parse().map_err(|_| "请求方法无效")?;
    if !matches!(
        method,
        Method::GET
            | Method::POST
            | Method::PUT
            | Method::PATCH
            | Method::DELETE
            | Method::HEAD
            | Method::OPTIONS
    ) {
        return Err("不支持此请求方法".into());
    }
    let client = Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(redirect::Policy::none())
        .build()
        .map_err(explain)?;
    let mut request = client.request(method.clone(), url);
    for (name, value) in input.headers {
        let name = header::HeaderName::from_bytes(name.as_bytes()).map_err(|_| "请求头名称无效")?;
        if matches!(
            name,
            header::CONTENT_LENGTH | header::TRANSFER_ENCODING | header::HOST
        ) {
            return Err(format!("请移除由客户端自动设置的请求头 {name}"));
        }
        let value = header::HeaderValue::from_str(&value).map_err(|_| "请求头值无效")?;
        request = request.header(name, value);
    }
    if !matches!(method, Method::GET | Method::HEAD) && !input.body.is_empty() {
        request = request.body(input.body);
    }
    let mut res = request.send().await.map_err(explain)?;
    let status = res.status().as_u16();
    let headers = res
        .headers()
        .iter()
        .map(|(key, value)| {
            (
                key.to_string(),
                String::from_utf8_lossy(value.as_bytes()).into_owned(),
            )
        })
        .collect();
    let mut bytes = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(explain)? {
        if bytes.len() + chunk.len() > LIMIT {
            return Err("响应超过 5 MiB，已停止读取".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(Response {
        status,
        headers,
        bytes: bytes.len(),
        body: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    fn request(url: &str) -> Request {
        Request {
            method: "POST".into(),
            url: url.into(),
            headers: vec![("X-Test".into(), "itools".into())],
            body: "hello".into(),
        }
    }

    #[tokio::test]
    async fn sends_body_and_returns_non_success_status_without_following_redirects() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = server.local_addr().unwrap();
        let peer = std::thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut reader = BufReader::new(&stream);
            let mut head = String::new();
            while !head.ends_with("\r\n\r\n") {
                assert_ne!(reader.read_line(&mut head).unwrap(), 0);
            }
            assert!(head.starts_with("POST /test?x=1 HTTP/1.1"));
            assert!(head.to_lowercase().contains("x-test: itools"));
            let mut body = [0u8; 5];
            reader.read_exact(&mut body).unwrap();
            assert_eq!(&body, b"hello");
            stream
                .write_all(
                    b"HTTP/1.1 302 Found\r\nLocation: /other\r\nContent-Length: 4\r\n\r\ntest",
                )
                .unwrap();
        });
        let reply = execute(request(&format!("http://{addr}/test?x=1")))
            .await
            .unwrap();
        peer.join().unwrap();
        assert_eq!(reply.status, 302);
        assert_eq!(reply.bytes, 4);
        assert_eq!(reply.body, "test");
        assert!(reply
            .headers
            .contains(&("location".into(), "/other".into())));
    }

    #[tokio::test]
    async fn rejects_unsupported_targets_and_bad_headers() {
        for url in ["file:///tmp/test", "https://user:secret@example.com/"] {
            assert!(execute(request(url)).await.unwrap_err().contains("HTTP(S)"));
        }
        let mut input = request("http://127.0.0.1/");
        input.headers[0].1 = "text\r\nBad: header".into();
        assert!(execute(input).await.unwrap_err().contains("请求头值"));
    }
}
