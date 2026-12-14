# VulnMart developer and security-lab targets.
# On Windows without GNU make, use the PowerShell equivalents noted beside each target
# (e.g. scripts\sec-test.ps1 for `make sec-test`).

COMPOSE = docker compose

.PHONY: up down seed sec-test sec-install logs ps

up:                      ## Start the whole stack (PowerShell: docker compose up -d --build)
	$(COMPOSE) up -d --build

down:                    ## Stop the stack, keep the database volume
	$(COMPOSE) down

seed:                    ## Re-run migrations + idempotent seed
	$(COMPOSE) run --rm migrate

sec-install:             ## Install security-test dependencies + the headless browser
	cd tests/security && npm ci && npx playwright install chromium

sec-test:                ## Run every security test (PowerShell: scripts\sec-test.ps1)
	cd tests/security && npm test

logs:
	$(COMPOSE) logs --tail=100 api

ps:
	$(COMPOSE) ps -a
