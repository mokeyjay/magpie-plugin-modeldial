// magpie's host entry for this plugin (package.json's main). magpie calls
// it with the host's input, whose `directory` is magpie's config folder,
// and with the plugin's options as the user set them — the service's port
// included, which magpie itself may move to a free port for a command that
// serves no pages (plugin-runtime.md, #5187). The page is loaded only
// through this host, so a package loaded by anything else (an OpenCode
// host, say) starts no service.
//
// The page's local service is declared in package.json's
// magpie.page.service, so magpie brings the host up when the page's HTML is
// served (pageHost, waiting 7s), and, in `magpie web`, proxies
// 127.0.0.1:<port> under the page's own token. The desktop window goes to
// 127.0.0.1 directly. Both are the documented shapes; nothing here guesses.
import { start } from "./server.js"

export default async function (input, options) {
  const directory = typeof input?.directory === "string" ? input.directory : ""
  // no config folder: not magpie's host (OpenCode loads the same entry)
  if (!directory) return {}
  start({ directory, options: options && typeof options === "object" ? options : {} })
  return {}
}