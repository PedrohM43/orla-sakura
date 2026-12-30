using System.Net.Http.Json;
using System.Text.Json;

namespace Orla.Painel;

// One request per private native-messaging port, never on the rail's port.
// A local chat cannot select a URL, start a process, install models or use tools.
internal static class LocalAssistant {
    static HttpClient Client() => new(new HttpClientHandler {
        AllowAutoRedirect = false, UseCookies = false, UseProxy = false
    }) {
        BaseAddress = new Uri("http://127.0.0.1:11434/"),
        MaxResponseContentBufferSize = 2 * 1024 * 1024,
        Timeout = TimeSpan.FromSeconds(150)
    };

    static string? Field(JsonElement value, string key) =>
        value.TryGetProperty(key, out var item) && item.ValueKind == JsonValueKind.String
            ? item.GetString() : null;

    static bool LocalName(string? model) =>
        model is { Length: > 0 and <= 127 } && char.IsAsciiLetterOrDigit(model[0])
        && !model.Contains("..") && !model.Contains("cloud",StringComparison.OrdinalIgnoreCase)
        && model.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or ':' or '-' or '/');

    static bool Remote(JsonElement item) =>
        !string.IsNullOrEmpty(Field(item,"remote_host")) || !string.IsNullOrEmpty(Field(item,"remote_model"));

    static async Task<JsonDocument> Request(HttpClient client, string endpoint, object? body,
                                           CancellationToken token) {
        using var response = body == null
            ? await client.GetAsync(endpoint, token)
            : await client.PostAsJsonAsync(endpoint, body, token);
        if(!response.IsSuccessStatusCode) throw new InvalidDataException();
        return JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
    }

    static List<object> Conversation(JsonElement input) {
        var turns = input.GetProperty("turns");
        int count = turns.GetArrayLength();
        if(count is < 1 or > 7 || count%2==0) throw new InvalidDataException();
        var messages = new List<object> {
            new {role="system",content="Você é o mascote do navegador Orla. Converse em português brasileiro, salvo se pedirem outro idioma. Seja gentil e conciso. Responda com texto simples. Você não tem acesso às abas, aos arquivos ou à tela e não pode executar ações."}
        };
        int total=0;
        for(int i=0;i<count;i++){
            var role=i%2==0 ? "user" : "assistant";
            string? content=Field(turns[i],"content");
            if(Field(turns[i],"role")!=role || string.IsNullOrWhiteSpace(content) ||
               content.Length>(role=="user"?1600:6000) || (total+=content.Length)>6000)
                throw new InvalidDataException();
            messages.Add(new {role,content});
        }
        return messages;
    }

    internal static async Task<object> Run(JsonElement input,CancellationToken stop) {
        string code="input";
        try {
            string? action=Field(input,"action");
            if(action is not ("list" or "chat")) throw new InvalidDataException();
            string? model=Field(input,"model");
            if(action=="chat" && !LocalName(model)) throw new InvalidDataException();
            var messages=action=="chat" ? Conversation(input) : null;

            using var client=Client();
            using var shortTimeout=CancellationTokenSource.CreateLinkedTokenSource(stop);
            shortTimeout.CancelAfter(TimeSpan.FromSeconds(6));
            code="unavailable";
            using var tags=await Request(client,"api/tags",null,shortTimeout.Token);
            var models=new List<string>();
            foreach(var entry in tags.RootElement.GetProperty("models").EnumerateArray()) {
                string? name=Field(entry,"model") ?? Field(entry,"name");
                // A local model has real weights. Cloud stubs only have metadata.
                if(LocalName(name) && !Remote(entry) && entry.TryGetProperty("size",out var size)
                    && size.TryGetInt64(out var bytes) && bytes>10_000_000 && !models.Contains(name!))
                    models.Add(name!);
                if(models.Count>=128)break;
            }
            if(action=="list")return new {type="models",models};
            code="model";
            if(!models.Contains(model!))throw new InvalidDataException();
            using var details=await Request(client,"api/show",new {model},shortTimeout.Token);
            var info=details.RootElement;
            if(Remote(info) || !info.TryGetProperty("model_info",out var metadata) ||
               metadata.ValueKind!=JsonValueKind.Object || !metadata.EnumerateObject().Any() ||
               (info.TryGetProperty("capabilities",out var features) &&
                !features.EnumerateArray().Any(f=>f.GetString()=="completion")))
                throw new InvalidDataException();
            code="answer";
            using var answer=await Request(client,"api/chat",new {
                model, messages, stream=false, think=false, keep_alive="90s",
                options=new {num_predict=512, num_ctx=4096}
            },stop);
            var reply=answer.RootElement;
            var text=Field(reply.GetProperty("message"),"content")?.Trim();
            if(string.IsNullOrEmpty(text)) throw new InvalidDataException();
            return new {type="answer",text=text.Length>6000 ? text[..6000] : text,
                        partial=text.Length>6000 || Field(reply,"done_reason")=="length"};
        } catch(OperationCanceledException) {
            return new { type="localError",code="timeout" };
        } catch(Exception) {
            // Do not echo Ollama responses, prompts or transport errors into logs.
            return new { type="localError",code };
        }
    }
}
