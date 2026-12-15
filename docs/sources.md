# Источники с версии 0.3.0

Сбор только на сервере, без стороннего агрегатора. `limits --refresh` проверяет текущие профили.

| Источник | Метод и ограничения |
|---|---|
| Codex | JSON-RPC по stdin/stdout `codex app-server`: initialize, initialized, account/rateLimits/read. Из primary и secondary берем 100 - usedPercent, windowDurationMins, resetsAt (Unix). |
| Claude | `claude /usage` в PTY, английские разделы Current session и Current week (all models), время UTC. Нет автоматического подтверждения доверия. При изменении терминальной разметки нужна проверка парсера. |
| Antigravity | `agy usage --json`, группы и окна, remaining_fraction * 100. |
| DeepSeek | API баланса, суммы по валютам. |
| Kimi, Z.AI | Экспериментальные запросы API, возможен ответ без данных. |
| Google, OpenCode, Zexkora, LM Studio | Каталог OpenCode, без измерения квот. |

Пропуск окна или сброса не равен нулю. Не складывать общие квоты. При смене аккаунта история по имени группы может объединять разные профили.
