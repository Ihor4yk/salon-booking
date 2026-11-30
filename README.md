# Salon Booking

A small salon appointment booking service.

## Tech Stack

- TypeScript
- Node.js
- Fastify
- Drizzle ORM
- PostgreSQL
- Vitest
- React
- Playwright

## Project Structure

- `backend/` — API and business logic
- `frontend/` — React application

## Status

Work in progress.

### AI Mistakes and Corrections

**Помилка під час генерації Drizzle ORM migration**

Під час створення схеми бази даних AI неправильно сформував порядок SQL-операцій у початковій міграції.

У таблиці `appointments` використовувався складений Foreign Key:

`(salon_id, master_id) → masters(salon_id, id)`.

Для його створення PostgreSQL вимагає, щоб комбінація колонок, на яку посилається Foreign Key, вже мала відповідне UNIQUE-обмеження або первинний ключ.

AI реалізував унікальність через `uniqueIndex()`. Проблема полягала в тому, що згенерована міграція спочатку намагалася створити Foreign Key, а вже після цього створювала унікальний індекс. Такий порядок операцій є некоректним для PostgreSQL.

**Як я виявив проблему:**

Перед застосуванням міграції я переглянув згенерований SQL-файл і перевірив порядок створення таблиць, індексів та Foreign Keys. Це дозволило виявити проблему ще до виконання міграції.

**Як я виправив проблему:**

Замість `uniqueIndex()` використав `unique()` у схемі Drizzle для створення складеного UNIQUE constraint на `(salon_id, id)`.

Після цього Drizzle згенерував правильний SQL: UNIQUE constraint створюється безпосередньо під час створення таблиці `masters`, а Foreign Key додається пізніше.

Повторно виконав TypeScript typecheck та Drizzle migration generation, перевірив згенерований SQL і переконався, що необхідні constraints створюються в правильному порядку.

Після виправлення міграція успішно застосувалася до PostgreSQL 18.7.

**Мій висновок:** AI може генерувати синтаксично коректний код, який не обов'язково відповідає обмеженням конкретної бази даних. Тому я перевіряю не тільки TypeScript-код, а й згенерований SQL та результат його виконання.