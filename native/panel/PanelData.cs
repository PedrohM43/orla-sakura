using Microsoft.Web.WebView2.Core;

namespace Orla.Painel;

internal static class PanelData {
    internal static async Task<CoreWebView2Controller> CreateViewAsync(
        CoreWebView2Environment env, nint window, Guid? privateSession) {
        if (privateSession is not Guid session) return await env.CreateCoreWebView2ControllerAsync(window);
        // The session ID is created in the split extension's temporary
        // database. Two browser profiles must never share app cookies.
        var options=env.CreateCoreWebView2ControllerOptions();
        options.ProfileName="OrlaAnonimo"+session.ToString("N");
        options.IsInPrivateModeEnabled=true;
        var controller=await env.CreateCoreWebView2ControllerAsync(window,options);
        if (controller.CoreWebView2.Profile.IsInPrivateModeEnabled) return controller;
        controller.Close();
        throw new InvalidOperationException();
    }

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
