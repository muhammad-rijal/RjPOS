# RjPOS Security Baseline

## Scope

Baseline keamanan menggunakan UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP) dan ISO/IEC 27001:2022. Dokumen ini diterjemahkan menjadi kontrol implementasi, test, dan evidence.

## Minimum Controls

- Data inventory, classification, processing purpose, retention, dan data subject request.
- RBAC/RBEC pada backend, least privilege, field masking, dan audit log append-only.
- TLS, secret management, Argon2id, rate limit, input validation, secure headers, dan environment separation.
- Threat model, dependency scan, secret scan, SAST/DAST, code review, backup, restore drill, dan incident response.
- Evidence disimpan pada `docs/`, CI artifact, audit log, dan runbook yang sesuai.

## Release Gate

Production release tidak boleh dilakukan jika ada temuan security severity tinggi, data pribadi tanpa tujuan/retensi, permission bypass, secret exposure, atau backup restore yang belum diuji.
