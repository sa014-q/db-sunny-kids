# Sunny Kids

Система управления детским садом: дети, посещаемость, питание, медкарты, оплата, персонал, зарплата, архив.

Node.js, Express, MySQL 8.0, JavaScript.

## Запуск

Нужны [Node.js](https://nodejs.org) 18+ и MySQL 8.0.

1. В MySQL Workbench под `root` откройте `kindergarten_db.sql` и выполните весь файл (Ctrl+Shift+Enter).
2. В папке `kindergarten-app` (там, где `server.js`) выполните:

   ```
   npm install
   npm start
   ```

3. Откройте http://localhost:3000

Если MySQL работает не на порту 3306 или порт 3000 занят, скопируйте `.env.example` в `.env` и поменяйте значения.

Повторный запуск `kindergarten_db.sql` пересоздаёт базу с нуля.

## Логины

Войти можно кнопками на странице входа.

| Роль | Логин | Пароль |
|---|---|---|
| Администратор | `kg_admin` | `Admin#2026kg` |
| Воспитатель | `teacher_nurgul` | `Teacher#2026kg` |
| Медсестра | `nurse_olga` | `Nurse#2026kg` |
| Повар | `cook_ruslan` | `Cook#2026kg` |
| Бухгалтер | `accountant_mairam` | `Account#2026kg` |
| Методист | `methodist_aigerim` | `Method#2026kg` |

После 5 неверных паролей подряд запись блокируется на сутки. Снять блокировку под `root`:

```sql
ALTER USER 'kg_admin'@'localhost' ACCOUNT UNLOCK;
```
"# db-sunny-kids" 
