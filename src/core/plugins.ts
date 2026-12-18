import type { Context } from '@deepseek-ai/cordis'
import { catalog, type Listing, type Release } from '../plugins/catalog'

const key = (item: Listing) => 'itools.plugin.' + item.id

export type Installed = { item: Listing; release: Release }
export type PluginAction = 'install' | 'uninstall' | 'removeWithUndo' | 'update' | 'undo'

export class Plugins {
  private readonly installed = new Map<
    string,
    {
      release: Release
      dispose(): Promise<void>
    }
  >()
  constructor(private host: Context) {}

  release(item: Listing) {
    return this.installed.get(item.id)?.release
  }

  list(): Installed[] {
    return catalog.flatMap((item) => {
      const release = this.release(item)
      return release ? [{ item, release }] : []
    })
  }

  private async mount(item: Listing, release: Release) {
    const plugin = await release.load()
    const fiber = this.host.plugin(plugin)
    try {
      await fiber
      if (!this.host.commands.items.has(item.command)) throw new Error('插件命令注册失败')
      return { release, dispose: () => fiber.dispose() }
    } catch (error) {
      await fiber.dispose()
      throw error
    }
  }

  async restore() {
    const failed: string[] = []
    for (const item of catalog) {
      try {
        const saved = localStorage.getItem(key(item))
        if (saved !== 'installed' && !saved?.startsWith('installed:')) continue
        const release = item.previous?.find((r) => saved === 'installed:' + r.version) ?? item
        this.installed.set(item.id, await this.mount(item, release))
        // Old installations used a flag without a version. A read-only store
        // should not prevent an already registered plugin from being used.
        if (saved !== 'installed:' + release.version) {
          try {
            localStorage.setItem(key(item), 'installed:' + release.version)
          } catch {
            // Retry the migration on the next startup.
          }
        }
      } catch {
        failed.push(item.title)
      }
    }
    return failed
  }

  async install(item: Listing, release: Release = item) {
    if (this.installed.has(item.id)) return
    const fiber = await this.mount(item, release)
    try {
      localStorage.setItem(key(item), 'installed:' + release.version)
      this.installed.set(item.id, fiber)
    } catch (error) {
      await fiber.dispose()
      throw error
    }
  }

  async update(item: Listing) {
    const current = this.installed.get(item.id)
    if (!current || current.release.version === item.version) return
    // Keep the old persisted version until the replacement registers successfully.
    await current.dispose()
    this.installed.delete(item.id)
    try {
      await this.install(item)
    } catch (error) {
      this.installed.set(item.id, await this.mount(item, current.release))
      throw error
    }
  }

  async uninstall(item: Listing) {
    const fiber = this.installed.get(item.id)
    if (!fiber) return
    localStorage.removeItem(key(item))
    await fiber.dispose()
    this.installed.delete(item.id)
  }
}
