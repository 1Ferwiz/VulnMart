
# VulnMart Architecture

## Architectural Style
Modular Monolith with feature-based organization.

## Technology Stack
- Frontend: React, TypeScript, Vite
- Backend: NestJS, TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Authentication: Server-side sessions with HTTP cookies
- Deployment: Docker Compose
- Reverse Proxy: Nginx

## Design Principles
- SOLID
- Separation of Concerns
- Dependency Injection
- High Cohesion and Low Coupling
- Clear module boundaries
- Automated testing

## Backend Responsibilities
- Controllers: HTTP request/response handling
- Services: Application and business logic
- Repositories: Data access where appropriate
- Guards: Authentication and authorization
- DTOs: Input contracts and validation
- Infrastructure: Database and external integrations

## Frontend Organization
Feature-based modules with shared reusable UI components.

## Deployment
- Frontend: Nginx container
- Backend: NestJS container
- Database: PostgreSQL container
- Session state: Server-side persistent storage
- Account avatars: Bounded, normalized image bytes in PostgreSQL. The user row and image update in one transaction.
- Password reset mail: Mailpit in the Docker network for the local lab
- Public application port: 3000
- Database accessible only within Docker network

## Security Lab
The Phase 0 threat model identifies 20 security scenarios for the assignment.
The [Module A threat controls](module-a-threat-controls.md) describe the current account implementation.

Each vulnerability must have a distinct root cause, a reference
in VULNS.md, and a reproducible security test.

Phase 3 will remediate the vulnerabilities while preserving
normal application functionality.
