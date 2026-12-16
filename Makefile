.PHONY: setup infra backend frontend worker dev migrate seed test lint build clean ivr-sim

VENV_DIR := backend/.venv
ifeq ($(OS),Windows_NT)
	PYTHON := "backend\.venv\Scripts\python.exe"
	VENV_PYTHON_FROM_BACKEND := ".venv\Scripts\python.exe"
	PIP := "backend\.venv\Scripts\pip.exe"
	SYS_PYTHON := python
	COPY_ENV := if not exist .env copy .env.example .env
	CLEAN_CMD := powershell -Command "Remove-Item -Recurse -Force -ErrorAction SilentlyContinue backend\.venv, frontend\.next, frontend\node_modules, backend\.pytest_cache, backend\.ruff_cache"
else
	PYTHON := backend/.venv/bin/python
	VENV_PYTHON_FROM_BACKEND := .venv/bin/python
	PIP := backend/.venv/bin/pip
	SYS_PYTHON := python3
	COPY_ENV := [ -f .env ] || cp .env.example .env
	CLEAN_CMD := rm -rf $(VENV_DIR) frontend/.next frontend/node_modules backend/.pytest_cache backend/.ruff_cache
endif

setup:
	$(COPY_ENV)
	$(SYS_PYTHON) -m venv $(VENV_DIR)
	$(PIP) install -r backend/requirements.txt
	cd frontend && npm install

infra:
	$(PYTHON) backend/scripts/check_infra.py

backend:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

frontend:
	cd frontend && npm run dev

worker:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m celery -A app.workers.celery_app worker --beat --loglevel=info

dev: infra
	@echo "Starting backend, worker, and frontend..."
	$(MAKE) -j3 backend worker frontend

migrate:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m alembic upgrade head

seed:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m seed.run_seed

ivr-sim:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m app.ivr.simulator

test:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m pytest -q
	cd frontend && npm test

lint:
	cd backend && $(VENV_PYTHON_FROM_BACKEND) -m ruff check app tests
	cd frontend && npm run lint

build:
	cd frontend && npm run build

clean:
	$(CLEAN_CMD)
