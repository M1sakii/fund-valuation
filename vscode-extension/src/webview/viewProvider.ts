import * as vscode from "vscode";
import { Controller } from "../controller";
import { Layout, loadPanelHtml } from "./html";

/** 侧边栏与底部面板共用，仅布局密度不同 */
export class ViewProvider implements vscode.WebviewViewProvider {
  constructor(
    private readonly layout: Layout,
    private readonly controller: Controller
  ) {}

  async resolveWebviewView(view: vscode.WebviewView): Promise<void> {
    const mediaUri = vscode.Uri.joinPath(this.controller.extensionUri, "media");
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [mediaUri]
    };

    view.webview.html = await loadPanelHtml(
      view.webview,
      this.controller.extensionUri,
      this.controller.uiTheme,
      this.controller.themeMode,
      this.controller.palette,
      this.layout
    );

    this.controller.attach(view.webview);
    view.onDidDispose(() => this.controller.detach(view.webview));
  }
}
