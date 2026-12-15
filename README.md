# AI Limits Monitor

Пользовательская служба `systemctl --user status ai-limits`. Интервал 300 секунд, история 31 день. Команды `limits`, `limits --refresh`, `limits --json`. Локальный HTTP на 127.0.0.1:8765: `/`, `/limits`, `/history`. На многопользовательской машине локальный порт доступен и другим локальным пользователям. Не публиковать наружу.

Для восстановления: `uv venv .venv`, `uv pip install -r requirements.txt`, ссылка `~/.local/bin/limits` на исполняемый `monitor.py`, `systemctl --user enable --now "$PWD/ai-limits.service"`. Установить CodexBar и agy, выполнить вход в нужные аккаунты. CLI проверяет текущие профили. Модели берутся из `opencode api get /api/model`. При смене профиля история по имени группы не разделяется автоматически.

Для тестов `.venv/bin/python -m unittest -v`. MCP запускается `.venv/bin/python tools_ai.py` по stdio. Клиент Desktop: `cd plugin`, `npm ci`, `npx vite build`. Подключить каталог плагина в глобальном `plugins` на сервере и каждом клиенте.

Telegram выключен. Для запуска позже выделить отдельного бота без webhook, передать через закрытое окружение `AI_LIMITS_BOT_TOKEN` и `AI_LIMITS_CHAT_ID` (положительный ID владельца личного чата), затем `.venv/bin/python telegram_optional.py`. Не использовать токен бота, уже занятого другой службой.

После аудита подключен прямой запрос DeepSeek `/user/balance`. Для ключей DeepSeek, Kimi и Z.AI используются только активные подключения из локальной SQLite OpenCode и фиксированные адреса провайдеров. Kimi вернул пустой ответ, Z.AI код 500. Google, Zexkora и OpenCode отображаются как инвентарь без квот. При отсутствии данных не подставлять фиктивные числа. Прогноз требует не менее часа последовательных замеров.
