import * as vscode from "vscode";
import { Controller } from "../controller";
import { loadPanelHtml } from "./html";

/** 编辑器区入口，单例复用 */
export class EditorPanel {
  private static current: EditorPanel | undefined;

  static show(controller: Controller): void {
    if (EditorPanel.current) {
      EditorPanel.current.panel.reveal();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "fundValuation.editor",
      "Fund Valuation",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(controller.extensionUri, "media")]
      }
    );

    EditorPanel.current = new EditorPanel(panel, controller);
  }

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly controller: Controller
  ) {
    panel.iconPath = vscode.Uri.joinPath(controller.extensionUri, "media", "icon.svg");

    void loadPanelHtml(
      panel.webview,
      controller.extensionUri,
      controller.uiTheme,
      controller.themeMode,
      controller.palette,
      "editor"
    ).then((html) => {
      panel.webview.html = html;
    });

    controller.attach(panel.webview);
    panel.onDidDispose(() => {
      controller.detach(panel.webview);
      EditorPanel.current = undefined;
    });
  }
}
