import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../components/ui/button'
import type { CredentialChoice, CredentialPrompt } from './credentials'
import type { Entry } from './records'
import { hasBody, parseCurl, type Draft } from './request'

export type Overlay = 'import' | 'save' | CredentialPrompt

function Dialog({ title, close, children }: { title: string; close(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('input,textarea,[data-cancel]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="http-dialog"
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="http-dialog-title">
          <strong>{title}</strong>
          <Button variant="ghost" size="icon-sm" aria-label="关闭" onClick={close}>
            <X />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function RequestDialog({
  mode,
  close,
  draft,
  current,
  favorites,
  save,
  load,
  confirm,
}: {
  mode: Overlay
  close(): void
  draft: Draft
  current?: Entry
  favorites: Entry[]
  save(name: string, group: string, withBody: boolean, id?: string): void
  load(d: Draft): void
  confirm(choice: CredentialChoice): void
}) {
  const [text, setText] = useState(
    mode === 'save' ? (current?.name ?? draft.url.split(/[?#]/)[0]) : '',
  )
  const [error, setError] = useState('')
  const [withBody, setWithBody] = useState(!current || !!current.request.body)
  const [group, setGroup] = useState(current?.group ?? '')
  const groups = [...new Set(favorites.map((entry) => entry.group).filter(Boolean))]
  if (typeof mode === 'object') {
    return (
      <Dialog title="确认发送凭据" close={close}>
        <p>
          {mode.from ? (
            <>
              当前凭据来自 <strong>{mode.from}</strong>。
            </>
          ) : (
            '当前凭据尚未绑定地址。'
          )}
          本次请求将发送到 <strong>{mode.to}</strong>
          ，请确认是否携带认证令牌、敏感请求头和敏感查询参数。
        </p>
        <div className="http-actions">
          <Button data-cancel variant="ghost" size="sm" onClick={close}>
            取消
          </Button>
          <Button variant="secondary" size="sm" onClick={() => confirm('remove')}>
            移除凭据并发送
          </Button>
          <Button size="sm" onClick={() => confirm('include')}>
            仅本次携带
          </Button>
        </div>
      </Dialog>
    )
  }
  const title = mode === 'import' ? '导入 cURL' : current ? '更新收藏' : '收藏请求'
  function perform(action: () => void) {
    try {
      action()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    }
  }
  return (
    <Dialog title={title} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          perform(() =>
            mode === 'import'
              ? load(parseCurl(text))
              : save(text.trim(), group.trim(), withBody, current?.id),
          )
        }}
      >
        {mode === 'import' ? (
          <>
            <textarea
              aria-label="cURL 命令"
              placeholder="curl https://api.example.com/users"
              spellCheck={false}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p>仅解析命令，发送时不自动跟随重定向。请先检查地址和参数。</p>
          </>
        ) : (
          <>
            <input
              aria-label="收藏名称"
              placeholder="收藏名称"
              required
              maxLength={180}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <label>
              收藏分组
              <input
                aria-label="收藏分组"
                placeholder="选择或输入分组名称"
                list="http-groups"
                autoComplete="off"
                value={group}
                maxLength={40}
                onChange={(e) => setGroup(e.target.value)}
              />
              <datalist id="http-groups">
                {groups.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
            {hasBody(draft.method) && draft.body && (
              <label>
                <input
                  type="checkbox"
                  checked={withBody}
                  onChange={(e) => setWithBody(e.target.checked)}
                />
                保存请求体
              </label>
            )}
            <p>
              收藏以明文保存在本机，自动排除认证令牌及常见敏感请求头和参数。请检查地址和请求体中的敏感信息。
            </p>
          </>
        )}
        <div className="http-actions">
          <Button type="button" variant="ghost" size="sm" onClick={close}>
            取消
          </Button>
          {current && mode === 'save' && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => perform(() => save(text.trim(), group.trim(), withBody))}
            >
              另存为
            </Button>
          )}
          <Button size="sm" type="submit">
            {mode === 'import' ? '导入' : '保存'}
          </Button>
        </div>
      </form>
      {error && (
        <p className="failed" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
