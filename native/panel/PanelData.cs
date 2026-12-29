using Microsoft.Web.WebView2.Core;

namespace Orla.Painel;

internal static class PanelData {
    // AllSite includes DOM storage, service workers and cookies. No paths,
    // origins or authentication data cross the native messaging channel.
    internal static async Task ClearAsync(CoreWebView2Environment environment, nint window) {
        var controller = await environment.CreateCoreWebView2ControllerAsync(window);
        try {
            controller.IsVisible = false;
            await controller.CoreWebView2.Profile.ClearBrowsingDataAsync(
                CoreWebView2BrowsingDataKinds.AllSite | CoreWebView2BrowsingDataKinds.DiskCache);
        } finally {
            controller.Close();
        }
    }
}
