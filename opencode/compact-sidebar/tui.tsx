import { Plugin } from "@opencode/plugin/tui"
import { onCleanup, onMount } from "solid-js"

const defaultWidth = 42
const compactWidth = 24

export default Plugin.define({
  id: "local.compact-sidebar",
  setup(context) {
    return context.ui.slot({
      prepend: "sidebar.footer",
      render: () => {
        let marker: import("@opentui/core").BoxRenderable | undefined

        onMount(() => {
          // OpenCode currently gives both the sidebar and its wrapper a fixed width.
          let sidebar = marker?.parent
          while (sidebar && sidebar.getWidth().value !== defaultWidth) {
            sidebar = sidebar.parent
          }
          const wrapper = sidebar?.parent
          if (!sidebar || !wrapper || wrapper.getWidth().value !== defaultWidth) return

          sidebar.maxWidth = compactWidth
          wrapper.maxWidth = compactWidth
          onCleanup(() => {
            sidebar.maxWidth = undefined
            wrapper.maxWidth = undefined
          })
        })

        return <box ref={(node) => { marker = node }} position="absolute" width={0} height={0} />
      },
    })
  },
})
