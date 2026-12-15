# Инвентаризация 15.12.2026

OpenCode v2.4.1: OpenAI OAuth, DeepSeek (один активный ключ из двух),
Google API, Kimi Code Plan Global и Z.AI Coding Plan (ключи), Zexkora
(переменная окружения), OpenCode и локальный LM Studio.
В PATH: claude, codex, agy, codexbar 0.84.0.

## Результат

Проверка без генерации. Для повторения: `codexbar usage --provider NAME --json`
по отдельности для каждого имени ниже, `agy usage --json` и
`opencode api get /api/experimental/usage/limits` в контексте проекта.
Использовать `audit.probe(argv)` без вывода ответа. В ответах есть персональные поля.

| Источник | Что доступно |
|---|---|
| codex | 300 и 10080 минут, оба сброса известны. OpenAI в OpenCode и Codex CLI совпадают по пользователю и аккаунту. Независимого подтверждения общего пула нет. |
| claude | 300 и 10080 минут, сброс только у недельного окна. Отдельная подписка CLI. |
| antigravity | CodexBar показывает два недельных окна. Предпочесть agy: он показывает также 5 ч для каждой группы. Не суммировать источники. |
| gemini | Нет входа в Gemini CLI. Ключ Google API в OpenCode не доказывает общую квоту с Antigravity. |
| kimi, deepseek | Автоматический веб-режим требует macOS. С `--source api` отсутствует ключ у CodexBar. Ключи из OpenCode не переносились. |
| zai | Нет доступного способа получения в авто- и API-режиме этой установки. |
| opencode | Веб-режим требует macOS, источник api не поддерживается. |
| Zexkora | Встроенный запрос OpenCode вернул пустой data для всей локации, включая эту интеграцию. |
| LM Studio | Локальные модели, облачная квота неприменима. |

CodexBar: `[0].usage.primary` и `secondary`, остаток в процентах =
`100 - usedPercent`, окно `windowMinutes`, сброс `resetsAt` в UTC.
Antigravity: `command.data.groups[].buckets[]`, окно `window` (weekly или 5h),
остаток `remaining_fraction * 100`, сброс `reset_time` в UTC.
При полном остатке поле сброса может отсутствовать. Пропуск не равен нулю.
Группы Gemini Models и Claude and GPT models относятся только к Antigravity.
Нет подтвержденных денежных остатков или разбивки общих окон по моделям.
