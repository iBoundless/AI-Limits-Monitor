# Развертывание AI Limits Monitor для LLM и администратора

Выполняйте этапы по порядку. Все блоки shell до раздела 5 выполняются в Bash на удаленном Linux-сервере, в одной сессии, под пользователем, у которого уже работает OpenCode. Не используйте root. Доступ к GitHub сам по себе не дает доступа к серверу.

## 1. Расположение и зависимости

Сверьте имя машины и пользователя с выбранным SSH-подключением. При неопределенности остановитесь до установки. Запрещено запускать AI CLI, запрашивать провайдеров или копировать их ключи на Desktop, даже при обрыве SSH.

```bash
hostname
id -un
command -v git uv python3 opencode systemctl
python3 --version
opencode --version
systemctl --user show-environment >/dev/null
command -v codex claude agy
```

Проверено на OpenCode 2.4.1. Нужны Git, системный Python 3.12+ в PATH, uv, пользовательский systemd и OpenCode v2 с `opencode api`, `opencode mcp`. Для каждого отсутствующего обязательного инструмента установите его по инструкции производителя в рамках разрешений пользователя либо сообщите блокер. Если нет пользовательского systemd, `loginctl enable-linger USER` может потребовать администратора. Для работы после выхода проверьте `loginctl show-user "$USER" -p Linger`.

Опциональные CLI должны находиться в `~/.local/bin`, `/usr/local/bin`, `/usr/bin` или `/bin`. Установите только нужные официальные CLI: `codex`, `claude`, `agy`. Вход выполняет владелец на сервере. Не печатайте файлы авторизации, сырые ответы или окружение.

Claude Code: монитор запускает `/usage` в каталоге установки. Если CLI требует подтверждения доверия, владелец должен сам проверить каталог и выполнить `claude /usage` в нем. Альтернатива: запишите абсолютный путь к уже доверенному каталогу без посторонних хуков в `~/.config/ai-limits/claude-cwd` одной строкой. Не подтверждайте доверие автоматически. Проверены Claude Code 2.1.347 (английский интерфейс) и Codex CLI 0.177.3. При изменении формата CLI возможны `empty`, `permission` или `timeout`.

**Границы доступа:** HTTP на `127.0.0.1:8765` без пароля виден другим пользователям сервера. Используйте доверенный хост, не открывайте порт наружу. При старте сборщик читает активные подключения из `~/.local/share/opencode/opencode.db` и обращается к официальным адресам DeepSeek, Kimi, Z.AI с соответствующими ключами. Если под стандартными ID настроены сторонние прокси или подменены провайдеры, не запускайте службу до проверки соответствия ключей. Установка рассчитана на стандартные пути OpenCode.

## 2. Получение и тесты

```bash
APP="$HOME/.local/share/ai-limits-monitor"
git clone --branch main https://github.com/iBoundless/AI-Limits-Monitor.git "$APP"
cd "$APP"
git rev-parse HEAD
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m unittest -v
```

При ошибке команды не переходите к следующей. При повторном запуске не клонируйте поверх существующей папки, проверьте `git remote get-url origin` и `git status --short`. Не пересоздавайте существующую `.venv`. Для обновления сохраните текущий SHA и используйте `git pull --ff-only` только на чистой ветке main. История хранится в `history.sqlite` рядом с кодом. Не удаляйте каталог при обновлении.

## 3. Служба и проверка

Сначала проверьте `command -v limits`, `systemctl --user cat ai-limits.service` и `ss -ltn 'sport = :8765'`. Отсутствие службы и команды ожидаемо при первой установке. Не заменяйте чужую команду или службу и не занимайте занятый порт. Для существующей установки в том же каталоге пропустите создание ссылки и перезапустите службу после `daemon-reload`.

```bash
mkdir -p "$HOME/.local/bin"
ln -s "$APP/monitor.py" "$HOME/.local/bin/limits"
export PATH="$HOME/.local/bin:$PATH"
systemctl --user enable --now "$APP/ai-limits.service"
systemctl --user is-active ai-limits
curl --noproxy '*' -fsS --retry 5 --retry-connrefused --retry-delay 2 http://127.0.0.1:8765/limits | python3 -c 'import json,sys; d=json.load(sys.stdin); print([(g["source"],g["status"],len(g["rows"])) for g in d["groups"]],len(d.get("models",{})))'
limits
```

Ожидаются `active`, JSON и строки доступных квот. Первый сбор занимает до 30 секунд. При ошибке проверьте `journalctl --user -u ai-limits -n 30 --no-pager` локально. Проверьте доступность CLI именно в PATH службы. `empty`, `missing`, `timeout`, `error` и «нет данных» не подтверждают доступность квоты. Сброс может отсутствовать. `limits --refresh` выполняет реальные запросы. Для прогноза нужен минимум час истории.

## 4. OpenCode Server

Сохраните резервную копию существующего глобального `opencode.json` или `opencode.jsonc` с правами только владельца вне репозитория. Учитывайте `XDG_CONFIG_HOME`. В массив `plugins` добавьте ровно один абсолютный путь, который выводит `realpath "$APP/plugin"`. Не вставляйте буквальную строку `$APP`. Сохраните комментарии JSONC, остальные плагины и параметры. Не устанавливайте этот каталог на Desktop.

Проверьте `opencode mcp list`. Только если запись `ai-limits` отсутствует:

```bash
opencode mcp add --global ai-limits -- "$APP/.venv/bin/python" "$APP/tools_ai.py"
```

При обновлении проверьте совпадение путей. Изменения загружаются автоматически, при необходимости `/reload`. Проверьте:

```bash
opencode mcp list
opencode api post /api/rpc/ai-limits/snapshot --data '{"input":{}}' | python3 -c 'import json,sys; s=json.loads(json.load(sys.stdin)["output"]["text"]); print("RPC groups:",len(s["groups"]))'
```

Ожидаются подключенный MCP и `RPC groups: 3`. В чате OpenCode вызовите `ai-limits.get_limits` и сравните время замера с CLI. Другие инструменты: `get_available_models`, `get_model_limits`, `get_reset_times`, `get_usage_history`. Telegram по умолчанию отключен.

## 5. Каждый компьютер с Desktop отдельно

Сначала выполните разделы 1-4 на сервере. На клиенте ставится только интерфейс.

### Windows 10/11: одной командой

Закройте OpenCode Desktop. На рабочем компьютере, а не в SSH-сессии, откройте PowerShell без прав администратора и выполните:

```powershell
irm https://raw.githubusercontent.com/iBoundless/AI-Limits-Monitor/main/install-windows.ps1 | iex
```

[install-windows.ps1](install-windows.ps1) скачивает GUI ZIP релиза v0.3.0 с GitHub, сверяет SHA-256, ставит плагин в `%USERPROFILE%\ai-limits` и добавляет путь в `plugins` глобального `opencode.json` или `opencode.jsonc` (учитывает `XDG_CONFIG_HOME`). Остальные настройки и комментарии сохраняются, запись старой версии AI Limits заменяется. Перед изменением создаются копии `opencode.json.bak-ДАТА` и `ai-limits.bak-ДАТА`. При поврежденном конфиге скрипт останавливается без изменений. К AI-провайдерам не обращается, ключи не читает. Повторный запуск безопасен.

Ожидается строка `Done. Restart OpenCode Desktop...`. Если агент работает на сервере, он не может выполнить этот шаг сам: передайте команду пользователю. Затем переходите к проверке ниже.

### macOS, Linux или ручная установка на Windows

Скачайте [только GUI ZIP](https://github.com/iBoundless/AI-Limits-Monitor/releases/latest/download/AI-Limits-Desktop.zip). Проверьте SHA-256 по описанию релиза. Распакуйте в новую папку. Должны быть только `ai-limits/package.json` и `ai-limits/dist/gui-experimental.cjs`. Не запускать Python, npm, CLI провайдеров и MCP на клиенте.

В глобальный `plugins` локального OpenCode добавьте абсолютный путь к распакованной папке `ai-limits`, сохранив остальные настройки. Примеры: `C:/Users/USER/ai-limits`, `/Users/USER/ai-limits`, `/home/USER/ai-limits`. Замените USER. Если установлена предыдущая версия, замените только ее путь. Конфигурация обычно в `~/.config/opencode/opencode.json` или `%USERPROFILE%\.config\opencode\opencode.json`.

### Проверка на любой ОС

В активной SSH-сессии вызовите `/limits`, сравните с CLI. В локальной сессии панель должна отказать в обновлении. Если Desktop классифицирует туннель как local, не отключайте защиту. Признак remote сам не гарантирует SSH. Для независимого веб-доступа запустите на клиенте `ssh -N -L 8765:127.0.0.1:8765 USER@SERVER` и откройте `http://127.0.0.1:8765/`. Для подтверждения сетевой изоляции отдельно проверьте исходящие соединения клиента при обновлении и обрыве SSH.

## 6. Откат и отчет

Удалите только добавленные пути плагинов и запись `ai-limits` из настроек MCP, сохранив прочие изменения. Для новой установки `systemctl --user disable --now ai-limits.service`. Удаляйте ссылку `~/.local/bin/limits` только если она ведет на установленный `monitor.py`. Сохраните SQLite. На Windows закройте Desktop, удалите путь `ai-limits` из `plugins` и папку `%USERPROFILE%\ai-limits`. Копию `opencode.json.bak-ДАТА` возвращайте, только если конфиг после установки не менялся. Для отката обновления на чистой копии вернитесь к записанному SHA, восстановите зависимости и перезапустите службу.

В отчете укажите версию, подтвержденные результаты CLI, systemd, API, RPC и MCP, доступность каждого источника, статус установки Desktop и непроверенные этапы. Не включайте учетные данные.
