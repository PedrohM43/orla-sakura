using Microsoft.Web.WebView2.Core;
using System.Text.Json;

namespace Orla.Painel;

internal sealed partial class PanelHost {
    // The launcher and WebView2 must follow the same profile across upgrades.
    static string ProfileRoot() {
        using var file = typeof(PanelHost).Assembly.GetManifestResourceStream("Orla.WindowsProfiles.json")
            ?? throw new InvalidDataException("Canais de perfil ausentes.");
        using var profiles = JsonDocument.Parse(file);
#if ORLA_SPACES
        const string channel = "preview";
#else
        const string channel = "stable";
#endif
        var name = profiles.RootElement.GetProperty(channel).GetString();
        if (name == null || !name.StartsWith("Orla", StringComparison.Ordinal) ||
            !name.All(ch => char.IsAsciiLetterOrDigit(ch) || ch == '-'))
            throw new InvalidDataException("Canal de perfil inválido.");
        return name;
    }
    static Task<CoreWebView2Environment> EnvironmentFor(Guid id,bool anonymous) {
        var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            ProfileRoot(),"Painel",anonymous ? "Anonimo" : id.ToString("D"));
        return CoreWebView2Environment.CreateAsync(userDataFolder:folder);
    }
}
