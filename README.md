# AI Limits Monitor

Монитор квот для OpenCode Desktop через SSH: CLI, веб-панель, история SQLite, уведомления, пять MCP-инструментов и опциональный Telegram. Сбор данных происходит на Linux-сервере. На рабочем компьютере устанавливается только интерфейс.

<img src="docs/desktop-panel.jpg" width="640" alt="Панель остатков лимитов в OpenCode Desktop: 5-часовые и недельные лимиты, баланс, история">

**[Инструкция для установки агентом или вручную](INSTALL.md)** · [Клиент Desktop](https://github.com/iBoundless/AI-Limits-Monitor/releases/latest/download/AI-Limits-Desktop.zip) · [Аудит источников](docs/sources.md) · [Лицензия MIT](LICENSE)

### Клиент для Windows 10/11

Когда серверная часть уже работает, закройте OpenCode Desktop и выполните в PowerShell на рабочем компьютере:

```powershell
irm https://raw.githubusercontent.com/iBoundless/AI-Limits-Monitor/main/install-windows.ps1 | iex
```

Откройте Desktop, включите «Использование AI» в «Настройки > Расширения > Плагины» и разрешите `server-rpc`. В SSH-сессии под полем ввода появятся 5-часовой и недельный остатки выбранной модели. Нажатие или `/limits` открывает все лимиты. Нужен Desktop 2.6 или новее. Подробности, macOS и Linux: [INSTALL.md, раздел 5](INSTALL.md#5-каждый-компьютер-с-desktop-отдельно).

### Задание для LLM

```text
Разверни https://github.com/iBoundless/AI-Limits-Monitor по INSTALL.md.
Определи, где ты работаешь. Серверные шаги выполняй только на моем выбранном
удаленном Linux-сервере OpenCode по SSH от пользователя OpenCode.
Если сервер не указан и ты не в подтвержденной SSH-сессии, уточни назначение.
Сохрани существующие настройки. Не запрашивай и не выводи токены.
На рабочих компьютерах только GUI из релиза. Telegram оставь выключенным.
Проверь службу, CLI, API, MCP и RPC. Покажи результат по каждому источнику,
неизвестные квоты не считай нулевыми. Если нет доступа к Desktop, дай команду
для Windows или ссылку на ZIP и оставшиеся шаги. Не выдавай непроверенные этапы за выполненные.
```

### Покрытие

| Источник | Как получаем данные |
|---|---|
| Codex | `codex app-server`, RPC `account/rateLimits/read` |
| Claude | `claude /usage` через виртуальный терминал Linux |
| Antigravity | `agy usage --json` |
| DeepSeek | Баланс через API |
| Kimi, Z.AI | Экспериментальные API, ответ может быть пустым |
| Остальные модели | Каталог OpenCode, наличие в каталоге не подтверждает квоту |

### Эксплуатация

Пользовательская служба `systemctl --user status ai-limits`. Интервал 300 секунд, при остатке ниже 20% каждые 60 секунд. История 31 день. Команды `limits`, `limits --refresh`, `limits --json`. Локальный HTTP на 127.0.0.1:8765: `/`, `/limits`, `/history`, `POST /refresh` (заголовок `X-AI-Limits: 1`, не чаще раза в 30 секунд; это же делает кнопка «Обновить»). Статус `blocked` у группы означает, что провайдер сам сообщил об исчерпании лимита. MCP возвращает `age_seconds` и `stale_after`. На многопользовательской машине локальный порт доступен и другим локальным пользователям. Не публиковать наружу.

Для восстановления: `uv venv .venv`, `uv pip install -r requirements.txt`, ссылка `~/.local/bin/limits` на исполняемый `monitor.py`, `systemctl --user enable --now "$PWD/ai-limits.service"`. Установите нужные официальные CLI на сервере и выполните вход. Для Claude требуется доверенная папка (см. INSTALL.md). Модели берутся из `opencode api get /api/model`. При смене профиля история по имени группы не разделяется автоматически.

Для тестов `.venv/bin/python -m unittest -v`. MCP запускается `.venv/bin/python tools_ai.py` по stdio исключительно на сервере. Каталог `plugin` подключать только на сервере. Исходники панели Desktop в `plugin/gui`, сборка не нужна: `cd plugin`, `node --test gui.test.mjs` (Node.js 24), `python3 package_desktop.py`. На клиенты ставить только содержимое `AI-Limits-Desktop.zip`. Панель требует активное нелокальное подключение; транспорт SSH задается в Desktop, флаг удаленного сервера сам по себе не подтверждает SSH.

Telegram выключен. Для запуска позже выделить отдельного бота без webhook, передать через закрытое окружение `AI_LIMITS_BOT_TOKEN` и `AI_LIMITS_CHAT_ID` (положительный ID владельца личного чата), затем `.venv/bin/python telegram_optional.py`. Не использовать токен бота, уже занятого другой службой.

После аудита подключен прямой запрос DeepSeek `/user/balance`. Для ключей DeepSeek, Kimi и Z.AI используются только активные подключения из локальной SQLite OpenCode и фиксированные адреса провайдеров. Kimi вернул пустой ответ, Z.AI код 500. Google, Zexkora и OpenCode отображаются как инвентарь без квот. При отсутствии данных не подставлять фиктивные числа. Прогноз требует не менее часа последовательных замеров.

### Лицензия

[MIT](LICENSE)
