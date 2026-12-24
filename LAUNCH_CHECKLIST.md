# astropro — Production Launch Checklist

> **Project:** Consultancy Platform (astropro)  
> **Version:** 1.0.0  
> **Checklist Owner:** Release Manager  
> **Last Updated:** 2026-12-08  
> **Status:** Pre-Launch Preparation

---

## 🎯 **Launch Criteria**

| Gate | Criteria | Status | Evidence |
|------|----------|--------|----------|
| **Code Complete** | All Phase 0 & 1 tasks merged to `main` | ⬜ | GitHub milestone |
| **CI Green** | All pipelines pass on `main` (typecheck, tests, build, Docker, secret scan) | ⬜ | GitHub Actions |
| **Staging Validated** | Staging deployment successful; smoke tests pass; manual QA sign-off | ⬜ | Staging URL + test report |
| **Security Review** | No critical/high findings from security audit; secrets scanned | ⬜ | Security report |
| **Load Test Passed** | System handles 2x expected peak load with <500ms p95 latency | ⬜ | k6 report |
| **Runbooks Ready** | Backup restore, secrets rotation, incident response documented & tested | ⬜ | Runbook URLs |
| **Monitoring Active** | Sentry, logs, metrics, alerts configured for production | ⬜ | Dashboard URLs |
| **Rollback Plan** | Documented & tested rollback procedure (<15 min) | ⬜ | Runbook |
| **Team On-Call** | On-call rotation defined; escalation paths documented | ⬜ | PagerDuty/Slack |

---

## ✅ **Pre-Launch Checklist (T-7 Days)**

### **Infrastructure & Deployment**

| # | Item | Verification Method | Owner | Status |
|---|------|---------------------|-------|--------|
| INFRA-1 | Production Docker images built & pushed to registry | `docker compose -f docker-compose.prod.yml config` validates; images exist in registry | DevOps | ⬜ |
| INFRA-2 | All required environment variables set in production (no `?` required vars missing) | `docker compose -f docker-compose.prod.yml config --quiet` succeeds | DevOps | ⬜ |
| INFRA-3 | DNS entries for the domain and for `*.` the domain point to the server; ports 80 and 443 open | `curl -sI https://your-domain.com` and `https://a-tenant.your-domain.com` | DevOps | ⬜ |
| INFRA-4 | DNS records configured (A/AAAA for domain, CNAME for api, www) | `dig +short yourdomain.com` resolves to LB/IP | DevOps | ⬜ |
| INFRA-5 | Database: production PostgreSQL provisioned, encrypted, backup enabled | Cloud console / `pg_dump` test | DevOps | ⬜ |
| INFRA-6 | Redis: production instance provisioned, AUTH enabled, TLS enabled | `redis-cli -h <host> -a <pass> ping` | DevOps | ⬜ |
| INFRA-7 | S3 bucket created; CORS policy set; encryption enabled; lifecycle rules | AWS Console / `aws s3api get-bucket-cors` | DevOps | ⬜ |
| INFRA-8 | CDN (CloudFront/Cloudflare) configured for S3 + frontend; WAF rules enabled | CDN console | DevOps | ⬜ |
| INFRA-9 | ElasticSearch (if used): provisioned, VPC, fine-grained access control | Cloud console | DevOps | ⬜ |
| INFRA-10 | Worker service healthcheck added to docker-compose.prod.yml | `docker compose -f docker-compose.prod.yml config` shows healthcheck | DevOps | ⬜ |
| INFRA-11 | Log aggregation configured (CloudWatch/Datadog/ELK); retention 90 days | Log console | DevOps | ⬜ |
| INFRA-12 | Metrics collection (Prometheus/Grafana or cloud equivalent) | Dashboard shows backend/frontend/worker metrics | DevOps | ⬜ |

### **Security & Compliance**

| # | Item | Verification Method | Owner | Status |
|---|------|---------------------|-------|--------|
| SEC-1 | No secrets in codebase (gitleaks scan passes) | `gitleaks detect --source . --verbose` | Security | ⬜ |
| SEC-2 | All API endpoints require authentication (except public) | Automated scan + manual review | Security | ⬜ |
| SEC-3 | Rate limiting active on all auth endpoints (`@Throttle`) | Code review + load test | Security | ⬜ |
| SEC-4 | CORS origins restricted to production domain only | `CORS_ORIGINS` env var | Security | ⬜ |
| SEC-5 | Helmet headers present (HSTS, X-Frame-Options, etc.) | `curl -I https://api.yourdomain.com` | Security | ⬜ |
| SEC-6 | Payment webhook signature verification implemented (Stripe, Razorpay, PayPal) | Code review + test webhook | Security | ⬜ |
| SEC-7 | File upload: MIME validation, size limits, virus scan, encrypted at rest | Code review + test upload | Security | ⬜ |
| SEC-8 | SQL injection prevention (Prisma parameterized queries only) | Code review | Security | ⬜ |
| SEC-9 | XSS prevention (React auto-escaping; no `dangerouslySetInnerHTML` without sanitization) | Code review | Security | ⬜ |
| SEC-10 | GDPR: data export & deletion endpoints implemented & tested | Manual test | Legal + Backend | ⬜ |
| SEC-11 | Consent recording at registration (terms, privacy, marketing) | Database check + UI test | Legal + Frontend | ⬜ |
| SEC-12 | Audit logging active for all sensitive actions | Database check | Backend | ⬜ |
| SEC-13 | 2FA enforced for admin/super_admin accounts | UI test | Backend + Frontend | ⬜ |
| SEC-14 | Dependency vulnerabilities: `npm audit --audit-level=high` passes | CI pipeline | Security | ⬜ |

### **Functional Testing**

| # | Item | Verification Method | Owner | Status |
|---|------|---------------------|-------|--------|
| FUNC-1 | User registration → email verification → login → JWT tokens | Manual + E2E test | QA | ⬜ |
| FUNC-2 | Google OAuth login → account linking → unlinking | Manual + E2E test | QA | ⬜ |
| FUNC-3 | Password reset flow (request → email → reset → login) | Manual + E2E test | QA | ⬜ |
| FUNC-4 | Consultant registration → KYC upload → admin verification → profile live | Manual + E2E test | QA | ⬜ |
| FUNC-5 | Consultant availability management (weekly + exceptions) | Manual + E2E test | QA | ⬜ |
| FUNC-6 | Client booking flow: search → select slot → payment → confirmation → meeting URL | Manual + E2E test | QA | ⬜ |
| FUNC-7 | Payment: Stripe (card) → webhook → status update → invoice generated | Manual + E2E test | QA | ⬜ |
| FUNC-8 | Payment: Razorpay (UPI/card) → webhook → status update | Manual + E2E test | QA | ⬜ |
| FUNC-9 | Payment: PayPal → webhook → status update | Manual + E2E test | QA | ⬜ |
| FUNC-10 | Refund flow: admin-initiated + user-requested → platform fee split | Manual + E2E test | QA | ⬜ |
| FUNC-11 | Appointment reminders: 24h & 1h email/SMS sent (queue worker) | Manual + time-travel test | QA | ⬜ |
| FUNC-12 | Document upload → encryption → download → share → access control | Manual + E2E test | QA | ⬜ |
| FUNC-13 | Video meeting: host URL vs participant URL; media controls work | Manual + E2E test | QA | ⬜ |
| FUNC-14 | Consultant dashboard: overview, appointments, earnings, reviews, schedule | Manual + E2E test | QA | ⬜ |
| FUNC-15 | Admin dashboard: users, consultants, payments, reports, settings | Manual + E2E test | QA | ⬜ |
| FUNC-16 | Real-time: WebSocket connection → notifications → appointment updates | Manual + E2E test | QA | ⬜ |
| FUNC-17 | AI chat: session create → message → response → token usage tracked | Manual + E2E test | QA | ⬜ |
| FUNC-18 | Search: consultant search by domain, rating, price, availability | Manual + E2E test | QA | ⬜ |

### **Performance & Reliability**

| # | Item | Verification Method | Owner | Status |
|---|------|---------------------|-------|--------|
| PERF-1 | Load test: 2x expected peak concurrent users (target: 500) | k6 script results | DevOps | ⬜ |
| PERF-2 | p95 latency < 500ms for critical paths (auth, booking, payment) | k6 results | DevOps | ⬜ |
| PERF-3 | Error rate < 0.1% under load | k6 results | DevOps | ⬜ |
| PERF-4 | Database connection pool sized correctly (no exhaustion under load) | Monitor `pg_stat_activity` | DevOps | ⬜ |
| PERF-5 | Redis memory usage stable; no key eviction under load | Redis INFO | DevOps | ⬜ |
| PERF-6 | Worker queue processing latency < 30s for reminders/notifications | BullMQ dashboard | DevOps | ⬜ |
| PERF-7 | Frontend: Lighthouse score > 90 (performance, accessibility, SEO) | Lighthouse CI | Frontend | ⬜ |
| PERF-8 | Static assets cached via CDN (Cache-Control headers) | `curl -I` | DevOps | ⬜ |
| PERF-9 | Database indexes present for all query patterns (no sequential scans) | `EXPLAIN ANALYZE` | Backend | ⬜ |
| PERF-10 | Horizontal scaling tested: 3 backend replicas + Redis adapter | Load balancer test | DevOps | ⬜ |

---

## ✅ **Launch Day Checklist (T-0)**

| # | Item | Verification Method | Owner | Status |
|---|------|---------------------|-------|--------|
| LAUNCH-1 | Final `main` branch tagged (e.g., `v1.0.0`) | `git tag v1.0.0 && git push --tags` | Release Manager | ⬜ |
| LAUNCH-2 | Production images pulled & verified on all nodes | `docker compose -f docker-compose.prod.yml pull` | DevOps | ⬜ |
| LAUNCH-3 | Database migration applied (migrate service completed) | `docker compose -f docker-compose.prod.yml logs migrate` | DevOps | ⬜ |
| LAUNCH-4 | All services healthy (backend, frontend, worker, nginx, db-backup) | `docker compose -f docker-compose.prod.yml ps` | DevOps | ⬜ |
| LAUNCH-5 | Health endpoints respond: `/api/v1/health/ready`, `/` | `curl -f https://api.yourdomain.com/api/v1/health/ready` | DevOps | ⬜ |
| LAUNCH-6 | Smoke test: register → login → book → pay → meeting | Manual | QA | ⬜ |
| LAUNCH-7 | Sentry receiving events (test error captured) | Sentry dashboard | DevOps | ⬜ |
| LAUNCH-8 | Logs streaming to aggregation (no errors in last 5 min) | Log dashboard | DevOps | ⬜ |
| LAUNCH-9 | Metrics dashboards showing traffic (requests, latency, errors) | Grafana/CloudWatch | DevOps | ⬜ |
| LAUNCH-10 | Alerting rules firing correctly (test alert triggered) | PagerDuty/Slack | DevOps | ⬜ |
| LAUNCH-11 | CDN cache warming (prefetch critical pages) | `curl` with `Cache-Control` | DevOps | ⬜ |
| LAUNCH-12 | DNS TTL lowered to 60s (for quick rollback if needed) | DNS provider | DevOps | ⬜ |
| LAUNCH-13 | On-call engineer acknowledged & has runbook access | Slack/PagerDuty | Release Manager | ⬜ |
| LAUNCH-14 | Stakeholders notified of launch | Slack/Email | Release Manager | ⬜ |

---

## ✅ **Post-Launch Checklist (T+1 to T+7 Days)**

| # | Item | Verification Method | Owner | Status |
|---|------|---------------------|-------|--------|
| POST-1 | Monitor error rates, latency, throughput (15-min intervals) | Dashboard | DevOps | ⬜ |
| POST-2 | Verify background jobs processing (reminders, notifications, retries) | BullMQ dashboard | DevOps | ⬜ |
| POST-3 | Check payment webhook success rates (Stripe/Razorpay/PayPal dashboards) | Gateway dashboards | Backend | ⬜ |
| POST-4 | Verify email/SMS delivery rates (SendGrid/Twilio dashboards) | Provider dashboards | Backend | ⬜ |
| POST-5 | Database backup completed & verified (pg_restore test) | `pg_restore --list` | DevOps | ⬜ |
| POST-6 | Certificates are renewed (Caddy does it by itself) | `docker compose logs caddy` shows no certificate errors | DevOps | ⬜ |
| POST-7 | Collect user feedback (support tickets, Sentry user feedback) | Sentry + Support | Product | ⬜ |
| POST-8 | Performance baseline documented (p50, p95, p99 for key endpoints) | Grafana | DevOps | ⬜ |
| POST-9 | Incident retrospective (if any) completed | Document | Release Manager | ⬜ |
| POST-10 | Launch metrics reported to stakeholders (users, bookings, revenue) | Dashboard + Report | Product | ⬜ |

---

## 🚨 **Rollback Plan**

### **Trigger Conditions**
- Error rate > 5% for 5 minutes
- p95 latency > 2s for 10 minutes
- Critical data corruption detected
- Security incident

### **Rollback Steps**

| Step | Action | Command | Owner | Time Estimate |
|------|--------|---------|-------|---------------|
| 1 | Acknowledge incident & notify team | Slack `/incident` | On-call | 1 min |
| 2 | Stop new deployments | GitHub Actions: cancel workflow | DevOps | 1 min |
| 3 | Revert DNS to previous IP (if blue/green) or previous image tag | DNS provider / `docker compose` | DevOps | 2 min |
| 4 | Rollback database migration (if schema changed) | `pg_restore` from pre-deploy backup | DevOps | 10 min |
| 5 | Verify health endpoints on rolled-back version | `curl` health checks | DevOps | 2 min |
| 6 | Run smoke test on rolled-back version | Manual | QA | 5 min |
| 7 | Confirm rollback complete & monitor | Dashboard | On-call | 5 min |
| 8 | Post-incident review scheduled | Calendar invite | Release Manager | 1 day |

**Total Rollback Target: < 15 minutes**

---

## 📞 **Escalation Contacts**

| Role | Name | Slack | Phone | Email | Backup |
|------|------|-------|-------|-------|--------|
| Release Manager | | | | | |
| Backend Lead | | | | | |
| Frontend Lead | | | | | |
| DevOps Lead | | | | | |
| Security Lead | | | | | |
| Product Owner | | | | | |
| Executive Sponsor | | | | | |

---

## 📋 **Go/No-Go Decision Matrix**

| Criteria | Weight | Score (1-5) | Weighted Score | Notes |
|----------|--------|-------------|----------------|-------|
| All Phase 0 tasks complete | 25% | | | Blockers |
| All Phase 1 tasks complete | 20% | | | Admin + Core |
| CI/CD pipeline green | 15% | | | Quality gate |
| Staging QA sign-off | 15% | | | Functional |
| Load test passed | 10% | | | Performance |
| Security review clean | 10% | | | Security |
| Runbooks tested | 5% | | | Ops readiness |
| **TOTAL** | **100%** | | **/5.0** | **≥ 4.0 = GO** |

---

## 📝 **Sign-Off**

| Role | Name | Signature | Date | Go/No-Go |
|------|------|-----------|------|----------|
| Release Manager | | | | |
| Backend Lead | | | | |
| Frontend Lead | | | | |
| DevOps Lead | | | | |
| Security Lead | | | | |
| Product Owner | | | | |

---

*Generated: 2026-12-08*  
*Template Version: 1.0*  
*Next Review: Pre-launch meeting (T-2 days)*
