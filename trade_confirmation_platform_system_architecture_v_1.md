# Trade Confirmation Platform – System Architecture (v1)

**Goal**: Receive trades from multiple sources, generate/sent confirmations to clients via multiple channels, capture client acceptance (“OK”), provide real‑time visibility to Operations, and deliver end‑of‑day confirmed records to a regulatory data lake. Design for high throughput, low latency, auditability, and regulatory compliance (e.g., FINMA, EMIR Refit, MiFID II, SFTR, CFTC).

---

## 1) High-Level Context (C4 – Level 1)
```mermaid
C4Context
    title Trade Confirmation Platform – Context
    Person(biz, "Business Ops", "Monitors status & resolves exceptions")
    Person(client, "Client / Counterparty", "Receives & affirms confirmations")
    System(tradeSystems, "Front/Middle Office Systems", "OMS/EMS, Risk, Murex, Calypso, in‑house")
    System(regLake, "Regulatory Data Lake", "EOD confirmed data for reporting/analytics")
    System(swift, "SWIFT / ISO 20022 Network", "MT5xx / pacs/semt/seev/flxf")
    System(fix, "FIX Network", "FIX 4.4/5.0 Confirmation (35=AK), affirmations")
    System(email, "Mail Gateway", "Secure email + S/MIME")
    System(web, "Client Portal", "Self‑service confirmations & affirmations")
    System_Boundary(tcp, "Trade Confirmation Platform") {
        System(api, "Ingestion & Normalization API")
        System(workflow, "Confirmation Workflow & Rules")
        System(delivery, "Delivery Orchestrator")
        System(ack, "Client Acknowledgement Service")
        System(ui, "Ops Console / Case Mgmt")
        System(store, "Trade & Confirmation Store")
        System(analytics, "Reporting & Lake Exporter")
    }
    Rel(tradeSystems, api, "Trades via Kafka/FIX/REST/SFTP")
    Rel(api, workflow, "Normalized Trades")
    Rel(workflow, delivery, "Confirmation artifacts + routes")
    Rel(delivery, swift, "MT/ISO 20022")
    Rel(delivery, fix, "FIX (35=AK), 3rd‑party venues")
    Rel(delivery, email, "PDF + S/MIME")
    Rel(delivery, web, "Portal events")
    Rel(client, ack, "Affirm/Reject via portal/FIX/ISO")
    Rel(ack, workflow, "OK status & exceptions")
    Rel(biz, ui, "Monitor & intervene")
    Rel(analytics, regLake, "EOD confirmed batch + lineage")
    Rel(store, analytics, "CDC/Events")
```

---

## 2) Logical Architecture (C4 – Level 2: Containers)
```mermaid
flowchart LR
  subgraph Ingestion
    A1[Gateway/API
    • REST (JSON)
    • FIX drop copy
    • SFTP (CSV/XML)
    • Kafka topics]
    A2[Schema Registry & Validation]
    A3[Normalizer & Enricher
       • map source -> canonical
       • static refdata (ISIN, LEI)
       • compute fields]
  end

  subgraph Core Services
    B1[Trade Store (OLTP)
       • Postgres/Oracle
       • Idempotency keys]
    B2[Event Bus (Kafka)]
    B3[Rules/Workflow Engine
       • BPMN/DMN
       • SLA timers]
    B4[Confirmation Generator
       • PDF/XML/ISO/FIX
       • Templates]
    B5[Delivery Orchestrator
       • channel adapters
       • retries, DLQ]
    B6[Acknowledgement Service
       • correlate OK/Reject
       • 3‑way match]
    B7[Ops Console & Case Mgmt
       • UI + RBAC]
  end

  subgraph External Channels
    C1[SWIFT/ISO 20022]
    C2[FIX Network]
    C3[Secure Email]
    C4[Client Portal]
  end

  subgraph Data & Analytics
    D1[Audit/Event Store (append‑only)]
    D2[Data Warehouse]
    D3[Lake Exporter (EOD/stream)]
    D4[Object Storage (Artifacts)]
  end

  A1-->A2-->A3-->B1
  B1--CDC/Domain Events-->B2
  B2-->B3-->B4-->B5
  B5-->C1
  B5-->C2
  B5-->C3
  B5-->C4
  C1--acks/ISO->B6
  C2--FIX ack->B6
  C3--link/callback->B6
  C4--affirm/reject->B6
  B6--status updates->B3
  B6--events->B2
  B2-->B7
  B2-->D1
  B1--snapshots->D2
  D1--curated->D2
  D2 & D1 --> D3
  B4-->D4
```

---

## 3) Canonical Data Model (high‑level)
- **Trade**: trade_id (global), source_id, deal_id, product_type (FX/Equity/FixedIncome/Derivatives), direction, quantity/notional, price, currency, trade_date, value_date, parties (LEI), accounts, venue, execution timestamps, trader, booking system.
- **Confirmation**: conf_id, trade_id, version, channel (SWIFT/FIX/Email/Portal), payload_uri (PDF/XML), hash, sent_at, delivery_status, delivery_attempts.
- **Acknowledgement**: ack_id, conf_id, client_id, method (portal/FIX/ISO), status (affirm/reject/qualified), reason_codes, ack_at.
- **Exceptions/Case**: case_id, category (break, stale, missing_field, routing), severity, SLA, owner, timeline.
- **Lineage**: source_message_id, schema_version, transformation_steps, checksum, signature, who/when.

> Use a **canonical JSON/Avro schema** with strict versioning. Maintain **idempotency** using (source_system, source_message_id) and **exactly‑once** semantics at the application layer.

---

## 4) End‑to‑End Flow (Sequence)
```mermaid
sequenceDiagram
  participant S as Source System
  participant G as Ingestion Gateway
  participant N as Normalizer
  participant T as Trade Store
  participant W as Workflow Engine
  participant C as Conf Generator
  participant D as Delivery Orchestrator
  participant Ch as Channels (SWIFT/FIX/Email/Portal)
  participant A as Ack Service
  participant O as Ops Console
  participant L as Lake Exporter

  S->>G: Trade message (FIX/JSON/CSV)
  G->>N: Validate + route
  N->>T: Upsert Trade (idempotent)
  T-->>W: DomainEvent.TradeUpserted
  W->>C: Build confirmation (PDF/XML/FIX)
  C-->>D: Artifact + routing plan
  D->>Ch: Send via channel
  Ch-->>A: Client OK/Reject
  A-->>W: Ack event
  W-->>O: Status updated (affirmed/rejected)
  Note over W: SLA timers trigger reminders/escalations
  O-->>W: Manual intervention (amend/resend)
  par End of Day
    T-->>L: Confirmed trades snapshot/CDC
    L-->>RegLake: EOD batch + metadata
  end
```

---

## 5) Channels & Formats
- **SWIFT / ISO 20022**: MT5xx legacy or ISO 20022 (e.g., *semt*, *seev*, *fxtr* family as applicable). Use a SWIFT service bureau or gateway; ensure bic/ric routing, acknowledgements (ACK/NACK), and store SWIFT FIN/ISO receipts.
- **FIX**: FIX 4.4/5.0 *Confirmation (35=AK)*, *ConfirmationRequest (AS)*, *ConfirmationAck (AU)*; support buy‑side OMS affirmations; correlate with ExecIDs/TradeIDs.
- **Email**: PDF confirmation generated from template; S/MIME signing + optional TLS enforced; deep link to portal for digital affirmations.
- **Portal**: SSO/OIDC for clients; role‑based permissions; view artifacts, compare details, provide **affirm / reject with reason codes**.

---

## 6) Rules, SLAs, and Workflows
- **Routing rules**: per client/product/channel fallback (e.g., preferred FIX, fallback email/portal).
- **Affirmation SLA**: e.g., T+0 by 21:00 CET; auto‑reminder at T+0 18:00; escalate to Ops if no response.
- **Break management**: mismatches (price, qty, settlement); auto‑open case; propose remedial actions (amend/resend/cancel & rebook).
- **Versioning**: if trade amended, issue **Amend Confirmation** with supersede link; maintain full version chain.

---

## 7) Data Lake Export (EOD & Streaming)
- **Authoritative dataset**: only **affirmed** or appropriately qualified confirmations by EOD.
- **Batch**: incremental partition by `trade_date=YYYY-MM-DD` and `as_of`; include **metadata.json** (schema version, counts, lineage hashes).
- **Streaming**: optional CDC topic for near‑real‑time regulatory consumers.
- **Formats**: Parquet + Delta/Iceberg tables for schema evolution; PII minimized/hashed where allowed; store artifact hashes for integrity.

---

## 8) Non‑Functional Requirements (NFRs)
- **Scalability**: stateless microservices behind API gateway; Kafka partitions per asset class/client; autoscale HPA; DB read replicas.
- **Resilience**: outbox pattern + transactional messaging; retries with exponential backoff; **dead‑letter queues** per channel; circuit breakers.
- **Latency/Throughput**: p99 under SLA (e.g., <2s ingest‑>send for real‑time flows); sustain peak (e.g., >5k trades/min burst).
- **Observability**: OpenTelemetry tracing, metrics (time‑to‑confirm, NACKs, resend rates), structured logs with correlation IDs.
- **Security**: mTLS, OAuth2/OIDC, per‑client keys, data‑at‑rest encryption (KMS/HSM), field‑level encryption for PII, audit trails (WORM storage).
- **Compliance**: retention policies (e.g., 5–10y), legal hold, GDPR/Swiss FADP data subject controls, access reviews, maker‑checker for rescinds.

---

## 9) Technology Reference Stack (suggested)
- **API & Gateway**: Kong/APIM with mTLS; REST + FIX acceptor (QuickFIX/J) + SFTP.
- **Eventing**: Apache Kafka + Schema Registry (Avro/JSON); Kafka Connect for CDC (Debezium).
- **Workflow/Rules**: Camunda 8 (BPMN/DMN) or Temporal + rules engine (Drools).
- **Data**: PostgreSQL/Oracle for OLTP; S3/OCI Object Storage for artifacts; Delta Lake/Iceberg on ADLS/S3/OCI for regulatory lake.
- **Docs/Artifacts**: PDF via wkhtmltopdf/WeasyPrint; XML/ISO builders.
- **Channels**: SWIFT connector (vendor/bureau), FIX (QuickFIX/J), Email (Postfix + S/MIME), Portal (React/Next.js, OIDC).
- **Ops UI**: React + GraphQL/REST; case mgmt backed by Elasticsearch/OpenSearch for search.
- **Infra**: Kubernetes, HPA, PodDisruptionBudgets, sealed‑secrets; GitOps (ArgoCD), CI/CD (GitHub Actions/Azure DevOps).

---

## 10) Data Governance & Lineage
- **Lineage capture**: every transformation step appended to an immutable **Event Store** (e.g., Kafka compacted + object storage snapshots).
- **Schema evolution**: backward‑compatible changes; blue/green deployment for producers/consumers.
- **Reference data**: golden sources (ISIN, LEI, holidays, settlement calendars) synced into a cached refdata service with TTL.

---

## 11) Security & Access Control
- **RBAC/ABAC** across services; client tenancy isolation (tenant_id propagated in JWT).
- **Digital signatures**: sign outbound confirmations; verify inbound acks (FIX/ISO signatures where supported); store signature & hash.
- **Key management**: HSM‑backed keys for SWIFT/ISO and S/MIME; automatic rotation.

---

## 12) Operational Playbooks
- **Runbooks**: DLQ drain + replay; resend confirmation; amend/supersede flow; SLA breach escalation.
- **Backfills**: controlled replay from Kafka with idempotent upserts and watermarking.
- **DR**: multi‑AZ primary, async cross‑region replica; RPO ≤ 5 min, RTO ≤ 60 min.

---

## 13) KPIs & Dashboards
- Time to first send (ingest→dispatch)
- Affirmation time (send→OK)
- % confirmed by SLA cutoff (e.g., T+0 21:00 CET)
- NACK/Reject rate by channel/client
- Exception age distribution; MTTD/MTTR
- Lake export success & record counts vs control totals

---

## 14) Example BPMN (affirmation with SLA & escalation)
```mermaid
flowchart TD
  A[Trade Upserted]-->B{Eligible for confirmation?}
  B--No-->Z[Park / Await Fix]
  B--Yes-->C[Generate Confirmation]
  C-->D[Select Channel(s)]
  D-->E[Send]
  E-->F{Ack received by SLA?}
  F--Yes-->G[Mark Confirmed]
  F--No-->H[Reminder]
  H-->I{Ack after reminder?}
  I--Yes-->G
  I--No-->J[Escalate to Ops]
  J-->K[Manual Action: resend / amend / cancel]
  K-->F
  G-->L[Publish Confirmed to Lake]
```

---

## 15) Future Extensions
- **Affirmation via blockchain notarization** (hash on chain for non‑repudiation).
- **AI assist** in break classification & remediation suggestions.
- **Client self‑service routing** preferences & APIs.

---

### Next steps (suggested)
1) Define canonical schemas per asset class and minimal MVP channel set (e.g., FIX + Portal).
2) Draft SLAs & routing policies per client.
3) Build thin vertical slice: Ingest → Generate PDF → Portal delivery → Portal OK → Ops view → EOD Lake file.
4) Expand to SWIFT/ISO and S/MIME email; add case mgmt and metrics.


---

## 16) DevOps Flow (CI/CD, GitOps, IaC)

### Pipeline Overview
```mermaid
flowchart LR
  A[Developer PR]
  B[CI Build]
  C[Unit & Static Tests]
  D[Container Build & SBOM]
  E[SAST/License/Secrets Scan]
  F[Ephemeral Env Tests]
  G[Artifact Registry]
  H[GitOps – ArgoCD]
  I[Dev Deploy]
  J[Int/QA Deploy]
  K[Perf & Chaos]
  L[UAT]
  M[Prod Deploy]
  N[Post‑deploy Checks]

  A-->B-->C-->D-->E-->F-->G-->H
  H-->I-->J-->K-->L-->M-->N
```

### Key Practices & Tools
- **Source Control & Branching**: trunk‑based with short‑lived feature branches; PR templates enforcing traceability (Jira/Azure Boards). Conventional commits; semantic versioning.
- **Build**: deterministic builds; containerize microservices; generate **SBOM** (CycloneDX) and image attestations (SLSA‑level provenance).
- **Testing**: unit, contract (PACT), component, integration, **end‑to‑end** (portal + channels via simulators), non‑functional (latency p95/p99, soak), and **data‑quality tests** (Great Expectations) over trade/confirmation datasets.
- **Security Gates**: SAST (CodeQL), dependency/License scanning, **secret scanning**, IaC policy (Open Policy Agent/Conftest), container scan (Trivy/Grype), image signing (cosign + keyless/OIDC), supply‑chain verification in admission controller.
- **Infrastructure as Code**: Terraform modules (network, Kafka, DB, K8s), Helm charts/Kustomize for apps, GitOps via **ArgoCD**; environment overlays (`dev`, `int`, `uat`, `prod`).
- **Environments**: ephemeral preview environments per PR (namespace‑scoped); shared `int` with channel simulators (FIX/SWIFT/email), `uat` with masked prod‑like data, **prod** multi‑AZ.
- **Deployments**: progressive delivery (blue/green, canary with Argo Rollouts), health probes, HPA, PDB, graceful drains; database migrations via Flyway/Liquibase with pre‑checks and rollback plan.
- **Observability**: OpenTelemetry traces; metrics SLOs (ingest→send <2s; send→OK SLA); **error budgets** drive release pace; log aggregation with PII redaction at source.
- **Release Management**: versioned Helm charts; release notes auto‑generated; feature flags for channel rollout; change windows with automated **pre‑/post‑deploy** checks.
- **Resilience/Chaos**: fault injection (latency/packet‑loss) on channel adapters; Kafka broker failover drills; backup/restore game‑days; DLQ replay simulations.
- **Data Pipelines**: CDC validations, schema‑registry compatibility checks (backward/forward), data‑contract tests before publishing to the **regulatory lake**; control totals & reconciliation.
- **Runbooks**: DLQ drain & replay, resend confirmation, amend/supersede, SLA breach escalation, lake export reconciliation; all codified as **operational playbooks** in repo.

### CI/CD Example (GitHub Actions/Azure DevOps)
- **CI**: on PR -> build, unit, contract tests, SAST, SBOM, image scan; publish to artifact registry (`:pr-<sha>`), spin up preview env and run smoke.
- **CD**: on tag `v*` -> promote image to `int` via GitOps; run integration/perf; manual gate for `uat`; automated canary to `prod` with error‑budget & SLO guards; auto‑rollback on failure signals.

### Change & Access Controls
- **SoD**: separate repos/rights for app vs platform; approval gates tied to risk (channels/SWIFT changes require **4‑eyes**).
- **Secrets**: Vault/Secrets Manager with short‑lived creds; KMS‑backed encryption; rotation pipelines; no secrets in CI logs.

### DORA Metrics Targets
- Deployment frequency: **daily** to non‑prod, **weekly** to prod (canary).
- Lead time: < **1 day** from merge to prod for low‑risk changes.
- Change failure rate: < **10%** with auto‑rollback.
- MTTR: < **30 min** guided by runbooks & observability.


---

## 17) Azure DevOps Tooling – Opinionated Setup

### Azure DevOps Services Mapping
- **Repos (monorepo or poly‑repo)**: `trade-confirmation/` with app services, Helm charts, Terraform/Bicep.
- **Pipelines**: multi‑stage YAML (build→test→scan→package→deploy); environment‑based approvals & checks.
- **Boards**: Epics = Streams (Ingestion, Workflow, Delivery, Acks, Ops UI, Lake); Features = vertical slices; User Stories/Tasks tied to PRs.
- **Artifacts**: Maven/npm feeds if needed; container images in **Azure Container Registry (ACR)**.
- **Test Plans**: manual test suites for UAT/production readiness (portal UX, SWIFT/FIX channel sims).

### Azure Resource Targets
- **AKS** for microservices; **Azure API Management** as north‑south gateway; **Event Hubs / Confluent Cloud** for Kafka API; **PostgreSQL Flexible Server** or **Azure SQL** for OLTP; **Azure Storage (Blob)** for artifacts; **Azure Data Lake Storage Gen2** + **Delta/Iceberg** for regulatory lake; **Key Vault** for secrets & certificates; **Entra ID** (OIDC) for portal auth; **Application Insights** + **Azure Monitor** for observability; **Defender for Cloud** for posture; **Front Door**/**App Gateway** for ingress.

### Service Connections & Identity
- Prefer **workload identity federation (OIDC)** from Azure Pipelines to Azure (no client secrets). Create service connections scoped per subscription/resource group with least privilege. Use **managed identities** in AKS pods for access to Key Vault/Storage (AAD Pod Identity/Workload Identity).

### Environments & Approvals
- `dev`, `int`, `uat`, `prod` defined as **Environments** in Azure DevOps with:
  - **Approvals & Checks**: required reviewers, branch filters, business hours, resource health checks, quality gates (tests ≥ 95% pass, error budget OK).
  - **Security scans as checks**: container/IaC scans must pass before promotion.

### Repo Structure (example, monorepo)
```
trade-confirmation/
├─ apps/
│  ├─ ingestion-api/
│  ├─ workflow-engine-adapter/
│  ├─ confirmation-generator/
│  ├─ delivery-orchestrator/
│  ├─ ack-service/
│  └─ ops-portal/
├─ channels/
│  ├─ fix-adapter/
│  ├─ swift-adapter/
│  └─ email-adapter/
├─ deploy/
│  ├─ helm/
│  │  ├─ charts/ (one per svc)
│  │  └─ values/ (dev/int/uat/prod)
│  ├─ kustomize/
│  └─ terraform/ (aks, acr, kv, sql, eventhubs, apim)
├─ data/
│  ├─ schemas/ (Avro/JSON)
│  ├─ contracts/ (PACT, Great Expectations)
│  └─ lake/ (DDL, Delta/Iceberg tables)
├─ tests/
│  ├─ component/
│  ├─ e2e/ (Playwright, channel sims)
│  └─ perf/ (k6)
├─ .azuredevops/
│  ├─ pipelines/
│  │  ├─ azure-pipelines.yml (or project‑level)
│  │  ├─ templates/ (jobs/steps)
│  │  └─ vars/ (variable templates)
│  └─ policies/ (OPA, Conftest)
└─ docs/
```

### Multi‑Stage Pipeline (YAML – overview)
```yaml
# .azuredevops/pipelines/azure-pipelines.yml
trigger:
  branches: { include: [ main ] }
pr:
  branches: { include: [ "*" ] }

variables:
  - template: vars/common.yml

stages:
- stage: Build_Test
  displayName: Build & Test
  jobs:
  - template: templates/job-build-test.yml

- stage: Containerize_Scan
  dependsOn: Build_Test
  jobs:
  - template: templates/job-containerize.yml
  - template: templates/job-security.yml

- stage: Deploy_Dev
  dependsOn: Containerize_Scan
  condition: succeeded()
  jobs:
  - template: templates/job-deploy-aks.yml
    parameters:
      environment: dev

- stage: Deploy_Int
  dependsOn: Deploy_Dev
  condition: and(succeeded(), eq(variables['Build.SourceBranch'], 'refs/heads/main'))
  jobs:
  - deployment: int
    environment: int
    strategy:
      runOnce:
        deploy:
          steps:
          - template: templates/steps-helm-upgrade.yml
            parameters: { environment: int }
          - template: templates/steps-run-e2e.yml

- stage: Deploy_UAT
  dependsOn: Deploy_Int
  condition: succeeded()
  jobs:
  - deployment: uat
    environment: uat
    strategy:
      canary:
        increments: [25, 50, 100]
        preDeploy:
          steps:
          - template: templates/steps-quality-gates.yml
        routeTraffic:
          steps:
          - template: templates/steps-helm-upgrade.yml
            parameters: { environment: uat }

- stage: Deploy_Prod
  dependsOn: Deploy_UAT
  condition: succeeded()
  jobs:
  - deployment: prod
    environment: prod  # approvals & checks here
    strategy:
      canary:
        increments: [10, 30, 60, 100]
        preDeploy:
          steps:
          - template: templates/steps-change-window-check.yml
          - template: templates/steps-backup-verify.yml
        routeTraffic:
          steps:
          - template: templates/steps-helm-upgrade.yml
            parameters: { environment: prod }
        on:
          failure:
            steps:
            - template: templates/steps-rollback.yml
```

### Template Snippets
**Build & Test**
```yaml
# templates/job-build-test.yml
jobs:
- job: build
  pool: { vmImage: 'ubuntu-latest' }
  steps:
  - task: NodeTool@0
    inputs: { versionSpec: '20.x' }
  - script: |
      pip install -r requirements.txt
      npm ci --workspaces
      npm run build --workspaces
      pytest -q
    displayName: Build & unit tests
  - task: PublishTestResults@2
    inputs: { testResultsFormat: 'JUnit', testResultsFiles: '**/junit.xml' }
  - task: PublishBuildArtifacts@1
    inputs: { PathtoPublish: 'dist', ArtifactName: 'dist' }
```

**Containerize & Sign**
```yaml
# templates/job-containerize.yml
jobs:
- job: container
  pool: { vmImage: 'ubuntu-latest' }
  steps:
  - task: AzureCLI@2
    displayName: 'Login with OIDC'
    inputs:
      azureSubscription: 'sc-oidc-tradeconf'
      scriptType: bash
      scriptLocation: inlineScript
      inlineScript: |
        az acr build --registry $ACR_NAME --image tradeconf/${{ parameters.service || 'all' }}:${{ variables['Build.BuildNumber'] }} .
  - script: cosign sign --yes $ACR_LOGIN_SERVER/tradeconf/*:${BUILD_BUILDNUMBER}
    displayName: 'Sign images with cosign'
```

**Security Scans**
```yaml
# templates/job-security.yml
jobs:
- job: sec
  pool: { vmImage: 'ubuntu-latest' }
  steps:
  - script: trivy image --exit-code 1 --severity HIGH,CRITICAL $ACR_LOGIN_SERVER/tradeconf/*:${BUILD_BUILDNUMBER}
    displayName: Container scan
  - script: conftest test deploy/terraform --policy .azuredevops/policies
    displayName: IaC policy check (OPA)
  - task: MicrosoftSecurityDevOps@1  # codeql, cred scan
```

**Deploy to AKS with Helm**
```yaml
# templates/job-deploy-aks.yml
parameters: { environment: '' }
jobs:
- deployment: ${{ parameters.environment }}
  environment: ${{ parameters.environment }}
  strategy:
    runOnce:
      deploy:
        steps:
        - task: AzureCLI@2
          inputs:
            azureSubscription: 'sc-oidc-tradeconf'
            scriptType: bash
            scriptLocation: inlineScript
            inlineScript: |
              az aks get-credentials -g rg-tradeconf-${{ parameters.environment }} -n aks-tradeconf-${{ parameters.environment }} --overwrite-existing
              helm upgrade --install tradeconf deploy/helm/charts/tradeconf \
                -f deploy/helm/values/${{ parameters.environment }}.yaml \
                --set image.tag=${BUILD_BUILDNUMBER}
        - task: Kubernetes@1
          inputs:
            command: 'checkHealth'
            useClusterAdmin: false
```

**Key Vault & Variables**
- Use **Variable Groups** linked to **Key Vault** for channel secrets (SWIFT keys, S/MIME certs). Reference in YAML via `variables:`.

### Quality Gates & Observability
- **Gates**: ADO Environments with **Approvals and Checks**: Required reviewers, Work Items linked, Minimum test pass %, Trivy/Defender pass, Health probes.
- **Telemetry**: Publish deployment annotations to **Application Insights**; KQL dashboards for p95 latency ingest→send, ack rates, DLQ depth.

### Classic vs YAML
- Prefer **YAML** multi‑stage. If using Classic Release for regulated change mgmt, model stages similarly and keep source in repo; use Release gates (REST health checks, query test results, approvals).

### Data Lake CI/CD
- Validate Delta/Iceberg schema changes with **Great Expectations** & Spark unit tests; publish Data Factory/Synapse pipelines via ADO pipelines with ARM/Bicep or Terraform; promote via environments.

### Security Baselines
- Branch policies (min 2 reviewers, build validation, no bypass); mandatory PR link to Boards; Signed commits; **CODEOWNERS** for sensitive paths (channels/*, lake/*).

### Example Boards Workflow
- **Epics**: TC‑INGEST, TC‑CONFGEN, TC‑DELIVERY, TC‑ACKS, TC‑OPSUI, TC‑LAKE, TC‑SECOPS.
- **Definition of Done** includes: telemetry dashboards updated, runbook updated, rollback verified in `int`.

