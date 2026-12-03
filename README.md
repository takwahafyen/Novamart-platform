# NovaMart Platform

[![CI Pipeline](https://github.com/takwahafyen/novamart-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/takwahafyen/novamart-platform/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/Docker-Multi--stage-blue.svg?logo=docker)](https://www.docker.com/)
[![Next.js](https://img.shields.io/badge/Next.js-13%2B-black?logo=next.js)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18.x-green.svg?logo=node.js)](https://nodejs.org/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest%20%7C%20Newman%20%7C%20Playwright-success)](https://vitest.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

NovaMart is a modern full-stack e-commerce ecosystem composed of a responsive customer storefront, a merchant administration dashboard, and a containerized Node.js/Express REST API backed by MongoDB, complete with automated multi-layer testing (Unit, Integration, Postman/Newman API contracts, and Playwright E2E).

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend (Storefront)** | Next.js 13, React 18, Reactstrap, Bootstrap/SCSS, React Hook Form, Centralized Fetch API Client (`frontend/services/api.js`) |
| **Admin Dashboard** | Next.js 14, React 18, Redux Toolkit, ApexCharts / Recharts |
| **Backend API** | Node.js 18 (ES Modules), Express.js, Mongoose ODM, JWT (`jsonwebtoken`), `bcryptjs`, Multer |
| **Validation & Security** | Zod v3 schema validation, RBAC (`protect` + `admin` middlewares), Dynamic multi-origin CORS, Non-root Docker |
| **Database** | MongoDB Atlas (Production) / `mongo:6.0` Docker Container (Local & CI) |
| **Testing & QA** | **Vitest** (Unit), **Supertest** (HTTP/DB Integration), **Postman + Newman** (Automated API Suite), **Playwright** (E2E Browser) |
| **DevOps & Hosting** | Docker (Multi-stage), Docker Compose, GitHub Actions CI/CD, GHCR, Render (Backend), Vercel (Frontend) |

---

## 🏛️ Architecture Overview

The repository is organized as a modular monorepo:

```text
├── backend/                  # Express.js REST API, Mongoose Models, Controllers, Zod Validators
├── frontend/                 # Next.js Customer Storefront (SSR / CSR) + Centralized API Client
├── admin-dash/               # Next.js Merchant Analytics & Catalog Dashboard
├── postman/                  # Postman Collection & CI Environment for Newman Automation
├── tests/
│   ├── unit/                 # Fast isolated Vitest unit tests (Auth, Zod, Utils, API Client)
│   ├── integration/          # Vitest + Supertest API & real MongoDB integration tests
│   └── e2e/                  # Playwright full-stack browser journeys
├── .github/workflows/        # CI/CD Workflows (Unit, MongoDB Integration, Newman, Playwright E2E, Docker)
├── Dockerfile                # Multi-stage production container build for backend
├── docker-compose.yml        # Local multi-service orchestration (Backend + MongoDB)
├── vitest.config.js          # Vitest configuration (Unit + Integration)
└── playwright.config.js      # Playwright E2E configuration
```

### Architecture Diagram

```mermaid
graph TD
    Client[Customer Browser] -->|HTTPS| Storefront[Next.js Storefront - Vercel]
    Admin[Merchant Browser] -->|HTTPS| Dashboard[Next.js Admin Dashboard]
    Storefront -->|REST API + JWT| API[Express API - Render / Docker]
    Dashboard -->|REST API + JWT| API
    API -->|Mongoose Driver| DB[(MongoDB Atlas / Docker mongo:6.0)]
```

---

## 🧪 Testing & Quality Assurance Strategy

NovaMart enforces a **4-layer automated testing pyramid** executed automatically **before every Pull Request** and push on `main` and `dev`.

### Where Each Test Layer Runs

| Test Layer | Tooling | Execution Environment | Database Used | Trigger / Timing |
| :--- | :--- | :--- | :--- | :--- |
| **1. Unit Tests** | Vitest | Local machine & GitHub Actions (`ubuntu-latest`) | None (isolated mocks) | Local (`npm run test:unit`) + Every Push & PR |
| **2. API Integration Tests** | Vitest + Supertest | GitHub Actions (`ubuntu-latest`) + Docker service | **Ephemeral `mongo:6.0` container** | Every Push & PR (`ci.yml`) |
| **3. Automated API Contract** | Postman + **Newman** | GitHub Actions (`ubuntu-latest`) + live Backend + Docker service | **Ephemeral `mongo:6.0` container** | Every Push & PR (`ci.yml`) |
| **4. End-to-End (E2E)** | **Playwright** (Chromium) | GitHub Actions (`ubuntu-latest`) + Next.js + Express + Docker service | **Ephemeral `mongo:6.0` container** | Every Push & PR (`ci.yml`) |
| **5. Container Verification** | Docker Buildx | GitHub Actions (`ubuntu-latest`) | N/A | Every PR (`ci.yml`) & Release (`backend-docker.yml`) |

> **Why ephemeral Docker `mongo:6.0` containers?** Automated tests never touch the production MongoDB Atlas database. Every CI run spins up a clean `mongo:6.0` container, seeds test data, verifies behavior, and tears down cleanly.

---

### 📋 Covered Test Scenarios

#### 1. Unit Tests (`tests/unit/`)
* **`authMiddleware.test.js`**: Rejects missing/malformed `Authorization` headers (`401`), invalid/tampered JWTs (`401`), deleted users (`401`), attaches `req.user` on valid tokens, and enforces the `admin` guard (`403` vs `next()`).
* **`validation.test.js`**: Tests Zod schemas (`registerSchema`, `loginSchema`, `updateUserSchema`, `createOrderSchema`, `updateOrderStatusSchema`, `addProductSchema`, `updateProductSchema`, `categorySchema`), multipart numeric coercion, email trim/lowercase normalization, and structured `400` responses from the `validate` middleware.
* **`securityAndUtils.test.js`**: Tests JWT signing (`createToken.mjs`), `User.matchPassword` bcrypt comparison & `isAdmin` default, and the frontend API client (`frontend/services/api.js`) SSR guard, Bearer header injection, and error parsing.

#### 2. API & Database Integration Tests (`tests/integration/`)
* **`api.test.js`** *(Stateless smoke)*: `/api/health` metrics (`200`), global API 404 handler, unauthenticated `401` rejections across protected routes, and `400` Zod rejections.
* **`db.integration.test.js`** *(Real MongoDB)*:
  * User registration (`201`), duplicate email rejection (`400`), login (`200`/`401`), non-password edit preserving bcrypt hash, `/api/users/profile` without `password`, and admin-only user listing (`403` vs `200`).
  * Admin-only category & product creation (`403` vs `201`), public product listing & category lookup, and invalid ObjectId (`400`).
  * **Order & Stock Integrity**: Rejects orders exceeding `countInStock` (`400`), ignores client-tampered `cartTotal` / `orderStatus`, computes totals strictly server-side, decrements product stock in MongoDB, enforces order ownership (`403` for other users), and restricts status updates & `/api/dashboard/dashboard-data` to admins.

#### 3. Automated Postman API Suite via Newman (`postman/`)
* **`postman/novamart.postman_collection.json`** + **`postman/ci.postman_environment.json`**:
  * `01 - Health Check`: Verifies `/api/health` reports `healthy` and `database: connected`.
  * `02 - Auth & RBAC`: Weak password rejection (`400`), dynamic customer signup (`201`), duplicate rejection (`400`), customer & admin logins (`200`), `/profile` check, and admin RBAC (`403` vs `200` without password exposure).
  * `03 - Categories & Products`: Customer blocked (`403`), admin creates category & product (`201`), public reads (`200`).
  * `04 - Orders, Server Total & Stock Decrement`: Unauthenticated block (`401`), stock overflow rejection (`400`), valid order creation verifying server-calculated `cartTotal` (`201`), stock decrement confirmation (`10 -> 8`), `/myorders`, and admin-only status transition to `Shipped`.
  * `05 - Dashboard & Cleanup`: Admin dashboard metrics check (`200` vs `403`) and resource cleanup (`DELETE`).

#### 4. End-to-End (E2E) Browser Tests (`tests/e2e/storefront.spec.js`)
* **Storefront Health**: Homepage loads in Chromium with zero uncaught runtime errors.
* **Login Error UX**: Invalid login displays visible `.alert-danger` feedback.
* **Register → Login Journey**: Registers a fresh account via UI, redirects to `/page/account/login`, logs in, redirects to `/`, and persists the JWT session in `localStorage`.
* **Checkout Auth Guard**: Unauthenticated access to `/page/account/checkout` renders the login form instead of billing details.
* **Full Checkout & Order Creation**: Seeds a real product & authenticated session, completes the Billing Details form, selects Cash On Delivery, intercepts `POST /api/orders` (`201` with server-calculated total), verifies redirection to `/page/order-success`, and confirms stock was decremented in MongoDB.

---

### ▶️ Running Tests Locally

```bash
# Install root dependencies (includes Vitest, Supertest, Newman, Playwright)
npm install

# 1. Fast Unit Tests & Stateless API Guards (no database required)
npm test
npm run test:unit

# 2. Full Vitest + Supertest Integration Tests (requires local or Docker MongoDB)
docker compose up -d mongodb
MONGO_TEST_URI=mongodb://127.0.0.1:27017/novamart_test npm run test:integration

# 3. Automated Postman Collection via Newman (with backend running on port 5000 + seeded admin)
node backend/scripts/seedAdmin.js
npm run test:newman

# 4. Playwright E2E Tests (with backend on :5000 and Next.js frontend on :3000)
npx playwright install chromium
npm run test:e2e
```

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- [Node.js](https://nodejs.org/) (v18.x or later)
- [Docker & Docker Compose](https://www.docker.com/) (Optional for containerized run)
- [Git](https://git-scm.com/)

### 1. Clone & Configure Environment

```bash
git clone https://github.com/takwahafyen/novamart-platform.git
cd novamart-platform

# Copy the environment file template
cp .env.example .env
```
Fill in your credentials in `.env` (MongoDB URI, JWT secret, etc.).

### 2. Run with Docker Compose (Recommended)

To launch the backend API and a local MongoDB instance with persistent volumes in one command:

```bash
docker compose up -d
```
The API is live at `http://localhost:5000` with the healthcheck available at `http://localhost:5000/api/health`.

### 3. Run Manually

```bash
# Install root dependencies
npm install

# Run backend
npm run backend

# In a separate terminal: Run customer storefront
cd frontend && npm install --legacy-peer-deps && npm run dev

# In another terminal: Run admin dashboard
cd admin-dash && npm install && npm run dev
```

---

## 🌳 Git & Branching Strategy (GitHub Flow)

This project follows an enterprise Git branching model:

* **`main` (Production)**:
  * Protected branch. Only merged via verified Pull Requests after all CI checks pass.
  * Triggers production deployment on **Render** (Backend), **Vercel** (Frontend), and pushes the Docker image to **GitHub Container Registry (GHCR)**.
* **`dev` (Staging / Integration)**:
  * Integration branch for pre-production testing and automated CI validation.
* **`feature/<name>`**:
  * Feature branches branched from `dev` and merged back using PRs.

```text
feature/* ──(PR + CI Checks)──> dev ──(PR + Full Test Suite)──> main ──> Docker GHCR + Render + Vercel
```

---

## ⚙️ CI/CD Pipeline — How It Works

Every `push` or `pull_request` targeting `dev` or `main` automatically triggers the GitHub Actions CI/CD pipeline before any code can be merged or released.

### 🔄 End-to-End CI/CD Flow

```mermaid
flowchart TD
    Trigger["Git Push or Pull Request (dev / main)"] --> J1["Job 1: unit-and-smoke - ubuntu-latest VM"]
    Trigger --> J2["Job 2: integration-and-newman - ubuntu-latest VM + mongo:6.0 Container"]
    Trigger --> J3["Job 3: frontend-e2e - ubuntu-latest VM + mongo:6.0 Container"]
    Trigger --> J4["Job 4: docker-build-check - ubuntu-latest VM"]

    J1 & J2 & J3 & J4 -->|All Checks Green| Merge{"Merge to main"}
    Merge -->|backend-docker.yml| Verify["verify-tests (npm test)"]
    Verify --> GHCR["Build & Push Docker Image to GHCR"]
    Merge -->|Auto-Deploy| Render["Render (Backend API)"]
    Merge -->|Auto-Deploy| Vercel["Vercel (Next.js Storefront)"]
```

### 📌 Jobs, Called Tests & Execution Locations

| Workflow & Job | Trigger | Tests / Commands Called | Where It Is Executed |
| :--- | :--- | :--- | :--- |
| **`ci.yml` → `unit-and-smoke`** | Every `push` & `PR` on `main`, `dev` | `node --check backend/index.js`<br>`npm run test:unit` (Vitest unit suite)<br>`npm run test:api` (Supertest guard smoke) | GitHub Actions ephemeral **`ubuntu-latest` VM** (Node.js 18, no database) |
| **`ci.yml` → `integration-and-newman`** | Every `push` & `PR` on `main`, `dev` | `npm run test:integration` (Vitest + Supertest DB suite)<br>`node backend/scripts/seedAdmin.js` + `node backend/index.js`<br>`npm run test:newman` (Postman collection via **Newman**) | GitHub Actions **`ubuntu-latest` VM** connected to an ephemeral **`mongo:6.0` Docker container** (ports `27017:27017`, destroyed after job) |
| **`ci.yml` → `frontend-e2e`** | Every `push` & `PR` on `main`, `dev` | `npm run build` (Next.js production build)<br>Starts Express (`:5000`) & Next.js (`:3000`)<br>`npm run test:e2e` (**Playwright** Chromium browser suite) | GitHub Actions **`ubuntu-latest` VM** with headless **Chromium** + Next.js + Express + ephemeral **`mongo:6.0` Docker container** |
| **`ci.yml` → `docker-build-check`** | Every `push` & `PR` on `main`, `dev` | `docker build -t novamart-backend:ci-check .` | GitHub Actions **`ubuntu-latest` VM** (Docker Engine building multi-stage `node:18-alpine` image) |
| **`backend-docker.yml` → `verify-tests`** | `push` to `main` (backend/Docker changes) | `npm test` (`vitest run tests/unit tests/integration/api.test.js`) | GitHub Actions **`ubuntu-latest` VM** (gates Docker release) |
| **`backend-docker.yml` → `build-and-push`** | After `verify-tests` passes on `main` | `docker/build-push-action@v5` (`./Dockerfile`) | GitHub Actions Docker Buildx → pushes image to **`ghcr.io/takwahafyen/novamart-platform/backend`** |
| **Continuous Deployment (CD)** | Merge / `push` to `main` | Backend Blueprint (`render.yaml`) & Frontend Next.js build | **Render** (`novamart-backend-yp4w.onrender.com`) & **Vercel** (`novamart-platform.vercel.app`) connected to **MongoDB Atlas** |

### 🛡️ How Each Stage Protects Production
1. **Before Pull Request Merge (`ci.yml`)**: All 4 parallel jobs must pass on GitHub Actions using isolated, ephemeral `mongo:6.0` Docker containers—guaranteeing production MongoDB Atlas data is never touched by tests.
2. **Container Gate (`backend-docker.yml`)**: Docker images are only pushed to GHCR if `verify-tests` succeeds on `main`.
3. **Live Cloud Deployment**: Once merged to `main`, Render runs `healthCheckPath: /api/health` before routing traffic, and Vercel serves the Next.js storefront configured with `NEXT_PUBLIC_API_URL`.

---

## 🛡️ Security Features
- **JWT + RBAC**: Protected endpoints with `protect` and `admin` middlewares and `.select('-password')` projection.
- **Zod Input Validation**: Strict request payload validation and sanitization on auth, product, category, and order routes.
- **Server-Side Integrity**: Cart totals are calculated strictly server-side from MongoDB product prices with stock validation & decrement.
- **Upload Filtering**: Multer restricts uploads to JPEG, PNG, and WebP images up to 5 MB.
- **Zero Secrets in VCS**: `.gitignore` excludes all `.env*` files.
- **Docker Least Privilege**: Production container runs as non-root `appuser` (UID 1001) with built-in `/api/health` check.

---

## 📄 License
Distributed under the MIT License.
