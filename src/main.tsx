import { TooltipProvider } from './components/ui/tooltip'
import { native, mac } from './core/platform'
import { createRoot } from 'react-dom/client'
import { createHost } from './core/host'
import { Plugins } from './core/plugins'
import App from './App'
import './style.css'

async function boot() {
  document.documentElement.dataset.platform = mac ? 'mac' : native ? 'desktop' : 'browser'
  const ctx = await createHost()
  const plugins = new Plugins(ctx)
  const failed = await plugins.restore()
  const root = createRoot(document.getElementById('root')!)
  root.render(
    <TooltipProvider delayDuration={450}>
      <App host={ctx} plugins={plugins} failed={failed} />
    </TooltipProvider>,
  )
  import.meta.hot?.dispose(() => {
    root.unmount()
    void ctx.fiber.dispose()
  })
}
boot().catch((error) => {
  document.getElementById('root')!.textContent = String(error)
})
