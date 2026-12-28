// Keep the ranking for simulation separate from the adjusted public sample.
export const top =
  "google.com youtube.com facebook.com instagram.com chatgpt.com x.com tiktok.com whatsapp.com bing.com reddit.com wikipedia.org amazon.com yahoo.co.jp yandex.ru gemini.google.com yahoo.com cloud.microsoft linkedin.com pinterest.com baidu.com naver.com claude.ai netflix.com live.com bilibili.com xhamster.com twitch.tv temu.com pornhub.com microsoft.com dzen.ru vk.ru canva.com xvideos.com weather.com nytimes.com stripchat.com news.yahoo.co.jp github.com xhamster46.desi espn.com walmart.com brave.com samsung.com mail.ru globo.com duckduckgo.com fandom.com t.me eporner.com".split(
    " ",
  );
export const online = top
  .filter((_, i) => ![26, 29, 34, 37, 40, 50].includes(i + 1))
  .concat(
    "ebay.com discord.com ozon.ru zoom.us apple.com threads.com".split(" "),
  );
