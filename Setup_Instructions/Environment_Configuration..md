# Environment Configuration Guide

This guide explains how to configure environment variables and settings for your application. The project uses **`pydantic-settings`** and **`python-dotenv`** to load and validate configuration values from a `.env` file.

---

## 📋 Table of Contents
1. [Quick Setup](#quick-setup)
2. [Environment Variables Reference](#environment-variables-reference)
3. [Sample `.env.example` File](#sample-envexample-file)
4. [Environment-Specific Configurations](#environment-specific-configurations)
5. [Security Best Practices](#security-best-practices)
6. [Troubleshooting](#troubleshooting)

---

## Quick Setup

1. Copy the example environment file in the root directory:
   ```bash
   cp .env.example .env
   ```
   *(On Windows Command Prompt, run: `copy .env.example .env`)*

2. Open `.env` in your editor and replace placeholder values with your actual credentials and settings.

3. Ensure `.env` is listed in your `.gitignore` file so sensitive data is never committed to version control.

---

## Environment Variables Reference

### Application Settings
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `APP_NAME` | No | `My FastAPI App` | Name of the application |
| `APP_ENV` | No | `development` | Current environment (`development`, `staging`, `production`) |
| `DEBUG` | No | `True` | Enables debug mode and detailed error responses |
| `HOST` | No | `0.0.0.0` | Host interface Uvicorn binds to |
| `PORT` | No | `8000` | Port Uvicorn listens on |
| `LOG_LEVEL` | No | `INFO` | Logging verbosity (`DEBUG`, `INFO`, `WARNING`, `ERROR`) |

### Database Settings
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `DATABASE_URL` | **Yes** | `sqlite:///./app.db` | SQLAlchemy connection string (e.g., PostgreSQL, MySQL, SQLite) |
| `DB_ECHO` | No | `False` | Logs all generated SQL statements when `True` |

### Security & CORS
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `SECRET_KEY` | **Yes** | — | Secret key used for signing tokens/sessions |
| `ALLOWED_ORIGINS` | No | `["http://localhost:3000"]` | JSON list or comma-separated allowed CORS origins |

### External Services & HTTP Clients
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `REQUEST_TIMEOUT` | No | `30` | Timeout (in seconds) for `httpx` / `requests` calls |
| `EXTERNAL_API_URL` | No | — | Base URL for any external API integration |
| `EXTERNAL_API_KEY` | No | — | API key for authenticating external requests |

---

## Sample `.env.example` File

```env
# Application
APP_NAME="My FastAPI App"
APP_ENV=development
DEBUG=True
HOST=0.0.0.0
PORT=8000
LOG_LEVEL=INFO

# Database (SQLAlchemy / Alembic)
DATABASE_URL=sqlite:///./app.db
# Example for PostgreSQL:
# DATABASE_URL=postgresql+psycopg2://user:password@localhost:5432/dbname
DB_ECHO=False

# Security
SECRET_KEY=change-me-to-a-secure-random-string
ALLOWED_ORIGINS=["http://localhost:3000","http://localhost:8000"]

# External Services
REQUEST_TIMEOUT=30
EXTERNAL_API_URL=https://api.example.com
EXTERNAL_API_KEY=your_api_key_here
```

---

## Environment-Specific Configurations

* **Development (`APP_ENV=development`)**
  * Set `DEBUG=True` and `DB_ECHO=True` (optional) for easier debugging.
  * SQLite (`sqlite:///./app.db`) can be used for quick local setup.
* **Staging / Production (`APP_ENV=production`)**
  * Always set `DEBUG=False` and `DB_ECHO=False`.
  * Use a production-grade database (e.g., PostgreSQL) and inject secrets via your hosting platform's secret manager (Docker secrets, AWS Secrets Manager, GitHub Actions Secrets, etc.) instead of a static `.env` file.

---

## Security Best Practices

* **Never commit `.env`:** Keep `.env` in `.gitignore` and only commit `.env.example` with dummy/placeholder values.
* **Generate strong secrets:** For `SECRET_KEY`, generate a cryptographically secure string:
  ```bash
  python -c "import secrets; print(secrets.token_urlsafe(32))"
  ```
* **Least privilege:** Use database and API credentials with only the minimum permissions required.

---

## Troubleshooting

* **ValidationError from `pydantic-settings` on startup**
  * Check that all **Required** variables are defined in `.env` and match their expected types (e.g., integers for `PORT`, booleans for `DEBUG`).
* **`.env` file not being loaded**
  * Verify that `.env` is in the project root directory where you run `uvicorn` or `alembic`.