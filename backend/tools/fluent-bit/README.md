# Wiresploit – Fluent Bit

## 1. Overview

Fluent Bit acts as the log collection and forwarding middleware in Wiresploit.

It receives captured communication events from capture nodes, including network packets and onboard bus communications, and forwards them to Elasticsearch for indexing and timeline analysis.

## 2. Architecture

```text
Capture Nodes
     |
     | HTTP (JSON events)
     v
Fluent Bit
     |
     | Elasticsearch Output
     v
Elasticsearch
     |
     v
Unified Timeline
```

## 3. Prerequisites

- Docker Desktop installed and running.
- Access to the Wiresploit Elasticsearch instance.
- Elasticsearch username and password.

## 4. Configuration

Create a `.env` file in this directory, alongside `docker-compose.yml`.

Add your Elasticsearch credentials:

```env
ES_USER=elastic
ES_PASS=YOUR_ELASTICSEARCH_PASSWORD
```

Do not commit the `.env` file or share your credentials.

Check `fluent-bit.conf` and update the Elasticsearch host if your environment uses a different address.

## 5. Start Fluent Bit

Open a terminal in this directory:

```powershell
docker compose pull
docker compose up -d
```

Check the container:

```powershell
docker compose ps
```

View logs:

```powershell
docker compose logs -f
```

## 6. Send a Test Event

Fluent Bit receives HTTP events on port `9880`.

Example using PowerShell:

```powershell
curl.exe -X POST "http://localhost:9880/" `
  -H "Content-Type: application/json" `
  -d '{ "timestamp": "2026-11-29T12:00:00Z", "event_type": "onboard", "protocol": "UART", "duration": 1004500, "length_bytes": 12, "payload_hex": "68656c6c6f20776f726c64" }'
```

Verify that the event appears in Elasticsearch.

## 7. Monitoring

Fluent Bit monitoring endpoint:

```text
http://localhost:2020/api/v1/metrics
```

## 8. Stop Fluent Bit

```powershell
docker compose down
```

This stops and removes the container without deleting the configuration or `.env` file.

## 9. Troubleshooting

| Problem | Possible solution |
|---|---|
| Docker command not found | Install and start Docker Desktop |
| Port 9880 unavailable | Check whether another process uses the port |
| Elasticsearch connection refused | Check the Elasticsearch host and network connectivity |
| Authentication error | Verify `ES_USER` and `ES_PASS` |
| Events not indexed | Check Fluent Bit logs and Elasticsearch mappings |

