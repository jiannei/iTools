import { createRoot } from 'react-dom/client'
import { createHost } from './core/host'
import * as json from './plugins/json'
import App from './App'
import './style.css'

async function boot() {
  const ctx = await createHost()
  await ctx.plugin(json)
  const root = createRoot(document.getElementById('root')!)
  root.render(<App host={ctx} />)
  import.meta.hot?.dispose(() => {
    root.unmount()
    void ctx.fiber.dispose()
  })
}
boot().catch((error) => {
  document.getElementById('root')!.textContent = String(error)
})
