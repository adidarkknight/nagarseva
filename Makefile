.PHONY: setup infra backend frontend worker dev migrate seed test lint build clean ivr-sim backup

setup:
	npm install
	@if [ ! -f .env ]; then cp .env.example .env; fi

infra:
	docker compose --profile infra up -d

backend:
	npx tsx server.ts

frontend:
	npx vite

worker:
	npx tsx -e "import { getDb } from './server/db'; import { startJobScheduler } from './server/jobs/scheduler'; getDb(); startJobScheduler(); console.log('NagarSeva job worker active');"

dev:
	npm run dev

migrate:
	npx tsx -e "import { getDb } from './server/db'; getDb(); console.log('Schema migrations verified.');"

seed:
	npm run seed

test:
	npm test

lint:
	npm run lint

build:
	npm run build

clean:
	npm run clean

ivr-sim:
	npm run ivr-sim

backup:
	npm run backup
