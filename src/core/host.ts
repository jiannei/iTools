import { Context, Service } from '@deepseek-ai/cordis'
import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'

export type Input = { text: string; filename?: string }
export interface PageProps {
  active: boolean
  back(hasContent?: boolean): void
  action?: string
  openFile(): void
  input?: Input
  notify(message: string): void
}
type Page = ComponentType<PageProps>
export type Command = {
  id: string
  title: string
  keywords: string[]
  icon: LucideIcon
  label: string
  aliases?: string[]
  detail: string
  sample?: string
  actions?: { id: string; title: string; icon: LucideIcon }[]
  accepts: (input: Input) => boolean
  execute: (input?: Input, action?: string) => void
}
export type Route = { id: string; input?: Input; action?: string }
declare module '@deepseek-ai/cordis' {
  interface Context {
    commands: Commands
    views: Views
  }
}

class Commands extends Service {
  items = new Map<string, Command>()
  constructor(ctx: Context) {
    super(ctx, 'commands')
  }
  register(cmd: Command) {
    if (this.items.has(cmd.id)) throw new Error('重复命令 ' + cmd.id)
    this.items.set(cmd.id, cmd)
    return () => {
      this.items.delete(cmd.id)
    }
  }
}

class Views extends Service {
  pages = new Map<string, Page>()
  constructor(ctx: Context) {
    super(ctx, 'views')
  }
  register(id: string, page: Page) {
    if (this.pages.has(id)) throw new Error('重复页面 ' + id)
    this.pages.set(id, page)
    return () => {
      this.pages.delete(id)
    }
  }
  open: (route: Route) => void = () => {}
}

export async function createHost() {
  const ctx = new Context()
  await ctx.plugin(Commands)
  await ctx.plugin(Views)
  return ctx
}
