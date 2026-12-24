# Disaster Recovery Runbook

## Overview
This runbook defines the Disaster Recovery (DR) procedures for the AstroPro consultancy platform. It establishes Recovery Time Objectives (RTO), Recovery Point Objectives (RPO), and step-by-step failover procedures for various disaster scenarios.

---

## 1. RTO/RPO Targets

| Service | RTO (Recovery Time Objective) | RPO (Recovery Point Objective) | Priority |
|---------|-------------------------------|--------------------------------|----------|
| **Primary Database (PostgreSQL)** | 30 minutes | 24 hours (daily backup) | P0 - Critical |
| **Redis Cache** | 15 minutes | 0 minutes (ephemeral) | P1 - High |
| **Application Servers (Backend)** | 10 minutes | N/A (stateless) | P0 - Critical |
| **Frontend (Next.js)** | 5 minutes | N/A (static) | P0 - Critical |
| **File Storage (S3)** | 60 minutes | 0 minutes (versioned) | P1 - High |
| **Message Queue (Redis/BullMQ)** | 30 minutes | 0 minutes | P2 - Medium |
| **Elasticsearch** | 60 minutes | 60 minutes | P2 - Medium |
| **Monitoring (Sentry/APM)** | 120 minutes | N/A | P3 - Low |

### Definitions
- **RTO**: Maximum acceptable downtime before service must be restored
- **RPO**: Maximum acceptable data loss measured in time

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                      PRODUCTION (Primary)                       │
├─────────────────────────────────────────────────────────────────┤
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐       │
│  │ Frontend │  │ Backend  │  │  Queue   │  │ Elastic  │       │
│  │  (Vercel)│──│ (K8s/ECS)│──│  Worker  │──│ Search   │       │
│  └──────────┘  └────┬─────┘  └──────────┘  └──────────┘       │
│                     │                                           │
│        ┌────────────┼────────────┐                             │
│        ▼            ▼            ▼                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                     │
│  │PostgreSQL│  │  Redis   │  │   S3     │                     │
│  │ (Primary)│  │ (Cluster)│  │ (Versioned)                    │
│  └──────────┘  └──────────┘  └──────────┘                     │
└─────────────────────────────────────────────────────────────────┘
                              │
                    ┌─────────┴─────────┐
                    ▼                   ▼
            ┌─────────────┐       ┌─────────────┐
            │   DR Site   │       │  Backups    │
            │ (Warm Standby)      │  (S3/Blob)  │
            └─────────────┘       └─────────────┘
```

---

## 3. Disaster Scenarios & Response Procedures

### Scenario 1: Primary Database Failure
**Trigger**: PostgreSQL primary becomes unavailable (hardware failure, network partition, corruption)

**Detection**: 
- Health checks fail (`/health` endpoint returns 503)
- Connection pool exhaustion alerts
- pg_dump backup job failures

**Response**:
```bash
# 1. Verify failure
kubectl exec -it postgres-primary -- pg_isready

# 2. Promote standby (if streaming replication configured)
kubectl exec -it postgres-standby -- pg_ctl promote -D /var/lib/postgresql/data

# 3. Update DNS/connection strings to point to new primary
#    - Update ConfigMap/Secret with new DB endpoint
#    - Rollout restart backend pods
kubectl rollout restart deployment/backend

# 4. Verify application connectivity
curl -f https://api.astropro.com/health

# 5. Re-establish replication from new primary
```

**Rollback**: Reverse DNS/config changes if failover was premature

---

### Scenario 2: Complete Region Outage
**Trigger**: Entire AWS region / data center unavailable

**Detection**:
- Multiple service health checks failing simultaneously
- Cloud provider status page confirms regional issue

**Response**:
```bash
# 1. Activate DR site (different region)
#    - Deploy infrastructure via Terraform to DR region
terraform apply -var="region=us-west-2" -var="environment=dr"

# 2. Restore database from latest verified backup
#    - Use backup verification service to confirm latest good backup
#    - Restore to new PostgreSQL instance in DR region
pg_restore -h dr-db.astropro.internal -U postgres -d astropro /backups/latest.dump

# 3. Deploy application stack to DR region
kubectl apply -k overlays/dr

# 4. Update DNS (Route53/Cloudflare) to point to DR endpoints
#    - Set TTL to 60s for fast failover
#    - Verify health checks pass

# 5. Notify stakeholders
#    - Post to status page
#    - Send Slack/email notifications
```

**RTO**: 45-60 minutes (depends on DR infrastructure provisioning time)
**RPO**: Up to 24 hours (last verified backup)

---

### Scenario 3: Application Deployment Failure
**Trigger**: Bad deployment causes application crashes/errors

**Detection**:
- Error rate spike in Sentry/APM
- Health check failures
- Increased 5xx responses

**Response**:
```bash
# 1. Immediate rollback
kubectl rollout undo deployment/backend
kubectl rollout undo deployment/frontend

# 2. If rollback fails, deploy last known good image tag
kubectl set image deployment/backend backend=astropro/backend:v1.2.3

# 3. Verify health
curl -f https://api.astropro.com/health

# 4. Investigate root cause in CI/CD pipeline
```

**RTO**: 5-10 minutes
**RPO**: 0 minutes (stateless)

---

### Scenario 4: Redis Cache Failure
**Trigger**: Redis cluster unavailable

**Detection**:
- Cache miss rate spikes
- Session/auth failures
- Queue processing stalls

**Response**:
```bash
# 1. Verify Redis status
redis-cli -c -h redis.astropro.internal ping

# 2. If cluster mode: failover to replica
redis-cli -c -h redis.astropro.internal CLUSTER FAILOVER

# 3. If complete loss: restart Redis and accept cache miss penalty
#    - Sessions will re-authenticate
#    - Rate limits reset (acceptable)
#    - Queue jobs re-queued from DB

# 4. Warm cache critical keys
#    - Pre-load consultant availability
#    - Pre-load active user sessions
```

**RTO**: 5-15 minutes
**RPO**: 0 minutes (ephemeral data)

---

### Scenario 5: S3/Object Storage Failure
**Trigger**: S3 bucket inaccessible or data corruption

**Detection**:
- File upload/download failures
- CDN 404 errors for assets
- Document processing job failures

**Response**:
```bash
# 1. Verify S3 status (check AWS status page)
# 2. If bucket issue: restore from cross-region replication (CRR)
#    - CRR should be enabled for disaster recovery
#    - Verify replication status in target bucket

# 3. If CRR not available: restore from versioned backups
#    - Use AWS Backup or manual version restore
#    - Point CDN to restored bucket

# 4. Update application config to use DR bucket
kubectl patch configmap storage-config -p '{"data":{"bucket":"astropro-dr-files"}}'
```

**RTO**: 30-60 minutes
**RPO**: 0 minutes (versioned + CRR)

---

### Scenario 6: Security Incident / Data Breach
**Trigger**: Unauthorized access detected, suspicious activity alerts

**Detection**:
- Sentry security alerts
- Unusual login patterns (geo-velocity, new devices)
- Audit log anomalies
- External reports

**Response**:
```bash
# 1. Immediate containment
#    - Revoke compromised API keys/tokens
#    - Rotate database credentials
#    - Block suspicious IPs at WAF

# 2. Assessment
#    - Determine scope of compromise
#    - Check audit logs for data exfiltration
#    - Verify backup integrity

# 3. Recovery
#    - Restore from clean backup if data tampered
#    - Force password reset for affected users
#    - Re-issue JWT secrets

# 4. Notification (legal requirement)
#    - GDPR: 72-hour notification to authorities
#    - User notification per privacy policy
```

---

## 4. Backup & Restore Procedures

These steps match the Docker Compose setup in this repository. The Kubernetes,
standby and multi-region steps elsewhere in this document describe
infrastructure that is **not** set up.

### 4.1 What is backed up
- **Service**: `db-backup` (`scripts/backup.sh`), daily (`BACKUP_INTERVAL_SECONDS`). Up to 24 hours of data can be lost.
- **Database**: `db_<time>.dump`, kept `BACKUP_RETENTION_DAYS` (30). Each one is test-restored before it counts.
- **Documents**: `documents_<time>.tar`, the files on the documents volume, still encrypted, kept `BACKUP_DOCUMENTS_RETENTION_DAYS` (7). Documents stored in S3 are not included: turn on versioning for that bucket.
- **Off-site**: both files go to `s3://$BACKUP_S3_BUCKET/backups/` when it is set. Nothing is deleted there by the script, so add a lifecycle rule (30 days). Deleted accounts stay in backups until those expire.
- **Not included**: `.env`, TLS certificates and Redis (queued jobs). Store `.env` safely elsewhere: without `DOCUMENTS_ENCRYPTION_KEY` and `CRYPTO_MASTER_KEY`, restored documents and stored secrets can't be read.
- **Alerts**: super admins get an email and an in-app notification when a backup fails or is overdue. State: `GET /api/v1/admin/backup/health`.

In the commands below:
```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml'
```

### 4.2 Back up now
```bash
dc run --rm db-backup once
```

### 4.3 Restore the database
```bash
# 1. Pick a backup (or copy an off-site one back first)
dc run --rm db-backup list
dc run --rm db-backup fetch db_20260101_030000.dump

# 2. Restore it into a new database, next to the live one
dc run --rm db-backup restore db_20260101_030000.dump

# 3. Look at it before switching
dc exec postgres psql -U postgres -d consultancy_platform_restored -c 'select count(*) from users'

# 4. Switch over. The old database is kept as consultancy_platform_old.
dc stop backend worker db-backup
dc exec postgres psql -U postgres \
  -c 'alter database consultancy_platform rename to consultancy_platform_old' \
  -c 'alter database consultancy_platform_restored rename to consultancy_platform'

# 5. Start again. This also applies any newer migrations.
dc up -d
```
On a new server, start only Postgres first (`dc up -d postgres`). Then run step 1,
and restore straight into the empty database's place. Always use `db-backup restore`:
`pg_restore` alone fails on a new server, because a dump does not contain the role
`platform_tenant`, which keeps the tenants apart.
```bash
dc exec postgres psql -U postgres -c 'alter database consultancy_platform rename to consultancy_platform_empty'
dc run --rm --no-deps db-backup restore db_20260101_030000.dump consultancy_platform
dc up -d
```

Payments, bookings and accounts made after the backup are missing from the
restored database. Compare with the payment gateways before reopening.

### 4.4 Restore the documents
```bash
dc run --rm -T --entrypoint cat db-backup /backups/documents_20260101_030000.tar \
  | dc exec -T backend tar -xf - -C /data/documents
```

## 5. Failover Checklists

### 5.1 Database Failover Checklist
- [ ] Confirm primary is truly down (not network blip)
- [ ] Verify standby is caught up (replication lag < 1s)
- [ ] Promote standby to primary
- [ ] Update application connection strings
- [ ] Restart application pods
- [ ] Verify application health
- [ ] Re-create standby from new primary
- [ ] Update monitoring/alerting targets
- [ ] Document incident timeline

### 5.2 Region Failover Checklist
- [ ] Confirm region-wide outage (multiple AZs)
- [ ] Provision DR infrastructure (Terraform)
- [ ] Restore database from latest verified backup
- [ ] Deploy application stack
- [ ] Run database migrations
- [ ] Update DNS records (low TTL)
- [ ] Verify all health checks pass
- [ ] Run smoke tests on critical paths
- [ ] Notify stakeholders via status page
- [ ] Monitor error rates and performance
- [ ] Plan failback when primary region recovers

### 5.3 Application Rollback Checklist
- [ ] Identify problematic deployment
- [ ] Execute `kubectl rollout undo`
- [ ] Verify rollback completes
- [ ] Check health endpoints
- [ ] Verify critical user flows
- [ ] Document root cause
- [ ] Block problematic image in CI/CD

---

## 6. Communication Plan

### Internal Communication
| Channel | Audience | Trigger | Template |
|---------|----------|---------|----------|
| Slack #incidents | Engineering, Ops | Any P0/P1 incident | `[INCIDENT] <service> - <impact> - <status>` |
| Slack #leadership | Management | P0 incidents > 15 min | Executive summary every 30 min |
| Email | All stakeholders | Region failover | Detailed impact assessment |

### External Communication
| Channel | Audience | Trigger | SLA |
|---------|----------|---------|-----|
| Status Page | Customers | Any user-facing degradation | Update within 15 min |
| Email | Affected users | Data breach, extended outage | Per legal requirements |
| Social Media | Public | Major outage > 1 hour | As needed |

### Status Page Updates
1. **Investigating**: Issue detected, assessing impact
2. **Identified**: Root cause known, working on fix
3. **Monitoring**: Fix deployed, watching for stability
4. **Resolved**: Service restored, postmortem scheduled

---

## 7. Testing & Validation

### 7.1 Scheduled DR Drills
| Drill Type | Frequency | Scope | Success Criteria |
|------------|-----------|-------|------------------|
| Backup Restore Test | Weekly (automated) | Single DB restore to test env | Restore completes < 30 min, data integrity verified |
| Failover Test | Monthly | Database failover | Application fails over < 5 min, zero data loss |
| Region Failover Test | Quarterly | Full region failover | RTO < 60 min, RPO < 5 min |
| Chaos Engineering | Bi-weekly | Random pod/node kills | No user-facing impact |

### 7.2 Drill Documentation Template
```markdown
# DR Drill Report - YYYY-MM-DD

## Drill Type: [Backup Restore / DB Failover / Region Failover]

## Participants:
- [ ] Platform Engineer
- [ ] Backend Engineer
- [ ] DevOps Engineer

## Timeline:
- Start: HH:MM UTC
- Failover initiated: HH:MM UTC
- Service restored: HH:MM UTC
- Validation complete: HH:MM UTC

## Results:
- Actual RTO: XX minutes (Target: XX)
- Actual RPO: XX minutes (Target: XX)
- Data integrity: PASS/FAIL
- Application health: PASS/FAIL

## Issues Encountered:
1. [Description and resolution]

## Action Items:
- [ ] Fix identified gap
- [ ] Update runbook
- [ ] Schedule follow-up drill
```

---

## 8. Runbook Maintenance

### Review Schedule
- **Monthly**: Review contact information, escalation paths
- **Quarterly**: Full runbook review with team walkthrough
- **After each incident**: Update based on lessons learned
- **After infrastructure changes**: Update procedures

### Version Control
This runbook is stored in the repository at `DISASTER_RECOVERY_RUNBOOK.md` and versioned with the codebase.

### Approval
| Role | Name | Date | Signature |
|------|------|------|-----------|
| Platform Lead | | | |
| Engineering Manager | | | |
| Security Officer | | | |

---

## 9. Quick Reference Commands

```bash
# Check the last backup
curl -H "Authorization: Bearer $TOKEN" https://api.astropro.com/api/v1/admin/backup/health

# List recent off-site backups
aws s3 ls "s3://$BACKUP_S3_BUCKET/backups/" | tail -20

# Check replication lag (if using streaming replication)
psql -h postgres-primary -c "SELECT * FROM pg_stat_replication;"

# Force DNS failover (Route53)
aws route53 change-resource-record-sets --hosted-zone-id ZXXXXXXXX --change-batch file://failover.json
```

---

## 10. Escalation Contacts

| Role | Primary | Secondary | PagerDuty |
|------|---------|-----------|-----------|
| Platform On-Call | | | P1-Platform |
| Database Admin | | | P1-Database |
| Security Lead | | | P1-Security |
| Engineering Manager | | | P1-Management |
| Executive Sponsor | | | P1-Executive |

---

*Last Updated: 2026-12-08*
*Version: 1.0*
*Next Review: 2027-01-08*