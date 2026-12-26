# 数据表与字段

共 271 张业务表，3,661 个字段。类型按 PostgreSQL 方言展示。主键标为 PK，外键列出目标表和字段。

[业务关系与迁移](databaseDoc.md) · [状态与角色](data-dictionary.md) · [生成脚本](../fastapi_be/scripts/export_schema_docs.py)

## hoimsystem_access_policy

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| kind | VARCHAR(8) | 否 | PK |
| subject_key | VARCHAR(40) | 否 | PK |
| version | INTEGER | 否 |  |
| allowed_json | TEXT | 是 |  |
| data_scope | VARCHAR(16) | 否 |  |
| disabled | BOOLEAN | 否 |  |
| updated_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_access_policy_audit

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| id | INTEGER | 否 | PK |
| actor_id | INTEGER | 否 |  |
| actor | VARCHAR(40) | 否 |  |
| subject | VARCHAR(80) | 否 |  |
| action | VARCHAR(40) | 否 |  |
| detail | TEXT | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_access_policy_guard

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| id | INTEGER | 否 | PK |

## hoimsystem_admission

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| admission_id | VARCHAR(36) | 否 | PK |
| admission_no | VARCHAR(20) | 是 |  |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| ward_id | INTEGER | 是 | → hoimsystem_ward.ward_id |
| bed_id | INTEGER | 是 | → hoimsystem_bed.bed_id |
| admission_type | INTEGER | 是 |  |
| admission_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| admission_diagnosis | VARCHAR(200) | 是 |  |
| chief_complaint | VARCHAR(200) | 是 |  |
| present_illness | VARCHAR(500) | 是 |  |
| past_history | VARCHAR(300) | 是 |  |
| deposit_amount | NUMERIC(12, 2) | 是 |  |
| discharge_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| discharge_diagnosis | VARCHAR(200) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_adverse_event

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| event_id | INTEGER | 否 | PK |
| event_type | VARCHAR(50) | 是 |  |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| description | VARCHAR(500) | 是 |  |
| severity | INTEGER | 是 |  |
| reporter_id | INTEGER | 是 | → hoimsystem_users.user_id |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |
| handle_result | VARCHAR(500) | 是 |  |

## hoimsystem_adverse_event_rca

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| rca_id | INTEGER | 否 | PK |
| event_id | INTEGER | 否 | → hoimsystem_adverse_event.event_id |
| event_summary | VARCHAR(500) | 否 |  |
| timeline | TEXT | 是 |  |
| root_cause | TEXT | 否 |  |
| corrective_actions | TEXT | 否 |  |
| pdca_cycle | VARCHAR(10) | 是 |  |
| responsible_dept | VARCHAR(100) | 是 |  |
| due_date | DATE | 是 |  |
| completed_date | DATE | 是 |  |
| effect_evaluation | TEXT | 是 |  |
| analyst_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_adverse_reaction

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| reaction_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| pharmaceutical_id | INTEGER | 是 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| symptom | VARCHAR(500) | 是 |  |
| severity | INTEGER | 是 |  |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reporter_id | INTEGER | 是 | → hoimsystem_users.user_id |
| status | INTEGER | 是 |  |
| note | VARCHAR(200) | 是 |  |
| status_resolution | VARCHAR(24) | 是 |  |
| resolution_note | VARCHAR(1000) | 是 |  |
| status_reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| status_reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_aki_assessment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| assessment_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| window_id | VARCHAR(36) | 否 | → hoimsystem_ai_observation_window.window_id |
| window_content_hash | VARCHAR(64) | 否 |  |
| rule_profile_id | VARCHAR(36) | 否 | → hoimsystem_ai_risk_rule_profile.rule_profile_id |
| rule_profile_content_hash | VARCHAR(64) | 否 |  |
| recipe_digest | VARCHAR(64) | 否 |  |
| evaluation_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_audio_asset

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| asset_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| encounter_ref | VARCHAR(64) | 是 |  |
| media_type | VARCHAR(80) | 否 |  |
| extension | VARCHAR(12) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| byte_size | INTEGER | 否 |  |
| duration_ms | INTEGER | 否 |  |
| sample_rate | INTEGER | 否 |  |
| channels | INTEGER | 否 |  |
| codec | VARCHAR(80) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| authorization_note | VARCHAR(1000) | 否 |  |
| authorized_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| withdrawn_by | INTEGER | 是 | → hoimsystem_users.user_id |
| withdrawn_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| withdrawal_note | VARCHAR(1000) | 否 |  |
| purged_by | INTEGER | 是 | → hoimsystem_users.user_id |
| purged_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| purge_note | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_audit_event

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| event_id | INTEGER | 否 | PK |
| actor_id | INTEGER | 否 | → hoimsystem_users.user_id |
| action | VARCHAR(80) | 否 |  |
| target | VARCHAR(120) | 否 |  |
| detail_json | TEXT | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_bed_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| series_id | VARCHAR(36) | 否 | → hoimsystem_ai_bed_series.series_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_bed_series

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| series_id | VARCHAR(36) | 否 | PK |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| ward_id | INTEGER | 否 | → hoimsystem_ward.ward_id |
| schema_version | VARCHAR(48) | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_bed_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_record_id | VARCHAR(36) | 否 | PK |
| source_kind | VARCHAR(32) | 否 |  |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| ward_id | INTEGER | 否 | → hoimsystem_ward.ward_id |
| schema_version | VARCHAR(40) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_charge_case_snapshot

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_snapshot_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_charge_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| case_snapshot_id | VARCHAR(36) | 否 | → hoimsystem_ai_charge_case_snapshot.case_snapshot_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 是 |  |
| result_hash | VARCHAR(64) | 是 |  |
| result_bytes | INTEGER | 是 |  |
| receipt_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| accepted_lease | VARCHAR(36) | 是 |  |

## hoimsystem_ai_charge_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_coding_case_snapshot

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_snapshot_id | VARCHAR(36) | 否 | PK |
| home_id | VARCHAR(36) | 否 | → hoimsystem_medical_record_home.home_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| rule_package_id | VARCHAR(36) | 是 | → hoimsystem_ai_coding_rule_package.package_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_coding_rule_package

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| package_id | VARCHAR(36) | 否 | PK |
| package_kind | VARCHAR(32) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_coding_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| case_snapshot_id | VARCHAR(36) | 否 | → hoimsystem_ai_coding_case_snapshot.case_snapshot_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_coding_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_deidentification_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_id | VARCHAR(36) | 否 | PK |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| schema_version | VARCHAR(48) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| parent_binding_hash | VARCHAR(64) | 否 |  |
| manifest_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_deidentification_release

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| release_id | VARCHAR(36) | 否 | PK |
| review_id | VARCHAR(36) | 否 | → hoimsystem_ai_deidentification_review.review_id |
| schema_version | VARCHAR(48) | 否 |  |
| release_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| artifact_json | TEXT | 否 |  |
| artifact_hash | VARCHAR(64) | 否 |  |
| artifact_bytes | INTEGER | 否 |  |
| valid_from | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| valid_until | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| maximum_downloads | INTEGER | 否 |  |
| download_count | INTEGER | 否 |  |
| last_download_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| last_download_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| manual_status | VARCHAR(40) | 否 |  |
| manual_reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| manual_review_json | TEXT | 是 |  |
| manual_reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_deidentification_review

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| review_id | VARCHAR(36) | 否 | PK |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_deidentification_case.case_id |
| schema_version | VARCHAR(48) | 否 |  |
| review_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| output_json | TEXT | 否 |  |
| output_hash | VARCHAR(64) | 否 |  |
| output_bytes | INTEGER | 否 |  |
| manual_status | VARCHAR(40) | 否 |  |
| manual_reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| manual_review_json | TEXT | 是 |  |
| manual_reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_deidentification_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_deidentification_run_source.run_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| claim_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| dispatch_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| accept_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| result_json | TEXT | 是 |  |
| result_hash | VARCHAR(64) | 是 |  |
| result_bytes | INTEGER | 是 |  |
| accepted_lease | VARCHAR(36) | 是 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_deidentification_run_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_deidentification_case.case_id |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| provider_id | INTEGER | 否 | → hoimsystem_ai_provider.provider_id |
| prompt_version_id | VARCHAR(36) | 是 | → hoimsystem_ai_prompt_version.prompt_id |
| prompt_origin | VARCHAR(32) | 否 |  |
| prompt_version | INTEGER | 否 |  |
| catalog_version | VARCHAR(40) | 否 |  |
| native_task_version | VARCHAR(80) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| source_json | TEXT | 否 |  |
| source_hash | VARCHAR(64) | 否 |  |
| source_bytes | INTEGER | 否 |  |
| source_projection_hash | VARCHAR(64) | 否 |  |
| source_content_hash | VARCHAR(64) | 否 |  |
| source_governance_hash | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_document_change_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_change_scope.scope_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| scope_content_hash | VARCHAR(64) | 否 |  |
| scope_governance_hash | VARCHAR(64) | 否 |  |
| baseline_original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| baseline_original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| baseline_original_governance_hash | VARCHAR(64) | 否 |  |
| candidate_original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| candidate_original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| candidate_original_governance_hash | VARCHAR(64) | 否 |  |
| inventory_hash | VARCHAR(64) | 否 |  |
| member_count | INTEGER | 否 |  |
| source_digest | VARCHAR(64) | 否 |  |
| source_bytes | INTEGER | 否 |  |
| source_json | TEXT | 否 |  |
| scope_governance_json | TEXT | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| scope_created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| scope_review_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_document_change_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_document_change_run_artifact.run_id |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_change_scope.scope_id |
| schema_version | VARCHAR(48) | 否 |  |
| lease_token | VARCHAR(36) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_bytes | INTEGER | 否 |  |
| result_json | TEXT | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| accept_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_document_change_scope

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| scope_id | VARCHAR(36) | 否 | PK |
| baseline_original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| baseline_original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| baseline_original_governance_hash | VARCHAR(64) | 否 |  |
| candidate_original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| candidate_original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| candidate_original_governance_hash | VARCHAR(64) | 否 |  |
| inventory_hash | VARCHAR(64) | 否 |  |
| member_count | INTEGER | 否 |  |
| scope_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| dependency_review | VARCHAR(20) | 否 |  |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_document_extraction_run_anchor

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| original_content_hash | VARCHAR(64) | 否 |  |
| original_governance_hash | VARCHAR(64) | 否 |  |
| source_digest | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |

## hoimsystem_ai_document_knowledge_publication

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| publication_id | VARCHAR(36) | 否 | PK |
| original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id, → hoimsystem_ai_document_span_candidate.original_id |
| original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| candidate_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_span_candidate.candidate_id |
| candidate_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_span_candidate.content_hash |
| knowledge_document_id | VARCHAR(36) | 否 | → hoimsystem_ai_knowledge_document.document_id |
| publication_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| published_by | INTEGER | 否 | → hoimsystem_users.user_id |
| published_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_document_original

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| original_id | VARCHAR(36) | 否 | PK |
| identity_json | TEXT | 否 |  |
| original_text | TEXT | 否 |  |
| raw_bytes_hash | VARCHAR(64) | 否 |  |
| raw_bytes_length | INTEGER | 否 |  |
| codepoint_length | INTEGER | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_document_rule_link

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| link_id | VARCHAR(36) | 否 | PK |
| original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| original_governance_hash | VARCHAR(64) | 否 |  |
| target_kind | VARCHAR(32) | 否 |  |
| risk_rule_profile_id | VARCHAR(36) | 是 |  |
| clinical_pathway_id | INTEGER | 是 |  |
| target_snapshot_hash | VARCHAR(64) | 否 |  |
| span_start | INTEGER | 否 |  |
| span_end | INTEGER | 否 |  |
| link_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| dependency_review | VARCHAR(20) | 否 |  |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_document_span_candidate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| candidate_id | VARCHAR(36) | 否 | PK |
| original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| original_governance_hash | VARCHAR(64) | 否 |  |
| span_start | INTEGER | 否 |  |
| span_end | INTEGER | 否 |  |
| candidate_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_drug_label_professional_review

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| professional_review_id | VARCHAR(36) | 否 | PK |
| source_binding_id | VARCHAR(36) | 否 | → hoimsystem_ai_drug_label_source.source_binding_id |
| source_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_drug_label_source.content_hash |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| signed_by | INTEGER | 否 | → hoimsystem_users.user_id |
| signed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_drug_label_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| source_binding_id | VARCHAR(36) | 否 | → hoimsystem_ai_drug_label_source.source_binding_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| mapping_seed | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| receipt_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| accept_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| result_json | TEXT | 是 |  |
| result_hash | VARCHAR(64) | 是 |  |
| result_bytes | INTEGER | 是 |  |
| accepted_lease | VARCHAR(36) | 是 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_drug_label_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_binding_id | VARCHAR(36) | 否 | PK |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| original_id | VARCHAR(36) | 否 | → hoimsystem_ai_document_original.original_id |
| original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_document_original.content_hash |
| original_governance_hash | VARCHAR(64) | 否 |  |
| identity_hash | VARCHAR(64) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| professional_review_id | VARCHAR(36) | 是 |  |
| professional_content_hash | VARCHAR(64) | 是 |  |
| professional_governance_hash | VARCHAR(64) | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_ecg_asset

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| asset_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| encounter_ref | VARCHAR(64) | 是 |  |
| content_hash | VARCHAR(64) | 否 |  |
| header_hash | VARCHAR(64) | 否 |  |
| signal_hash | VARCHAR(64) | 否 |  |
| byte_size | INTEGER | 否 |  |
| header_byte_size | INTEGER | 否 |  |
| signal_byte_size | INTEGER | 否 |  |
| metadata_json | TEXT | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| authorization_note | VARCHAR(1000) | 否 |  |
| authorized_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| withdrawn_by | INTEGER | 是 | → hoimsystem_users.user_id |
| withdrawn_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| withdrawal_note | VARCHAR(1000) | 否 |  |
| purged_by | INTEGER | 是 | → hoimsystem_users.user_id |
| purged_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| purge_note | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_feature_config

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| feature_key | VARCHAR(64) | 否 | PK |
| enabled | INTEGER | 否 |  |
| provider_id | INTEGER | 是 | → hoimsystem_ai_provider.provider_id |
| allowed_roles_json | TEXT | 否 |  |
| validation_status | VARCHAR(24) | 否 |  |
| validation_note | TEXT | 否 |  |
| validated_by | INTEGER | 是 | → hoimsystem_users.user_id |
| validated_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| active_prompt_id | VARCHAR(36) | 是 | → hoimsystem_ai_prompt_version.prompt_id |
| daily_limit | INTEGER | 否 |  |
| revision | INTEGER | 否 |  |
| updated_by | INTEGER | 否 | → hoimsystem_users.user_id |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_feedback

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| feedback_id | VARCHAR(36) | 否 | PK |
| run_id | VARCHAR(36) | 否 | → hoimsystem_ai_run.run_id |
| reviewer_id | INTEGER | 否 | → hoimsystem_users.user_id |
| outcome | VARCHAR(24) | 否 |  |
| comment | VARCHAR(2000) | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_forecast_series

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| series_id | VARCHAR(36) | 否 | PK |
| name | VARCHAR(120) | 否 |  |
| target | VARCHAR(48) | 否 |  |
| scope | VARCHAR(24) | 否 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| date_from | DATE | 否 |  |
| date_to | DATE | 否 |  |
| timezone | VARCHAR(100) | 否 |  |
| time_basis | VARCHAR(40) | 否 |  |
| source_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| registration_digest | VARCHAR(64) | 否 |  |
| coverage_note | VARCHAR(2000) | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_image_asset

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| asset_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| imaging_order_id | VARCHAR(36) | 否 | → hoimsystem_imaging_order.imaging_order_id |
| encounter_ref | VARCHAR(64) | 是 |  |
| content_hash | VARCHAR(64) | 否 |  |
| original_hash | VARCHAR(64) | 否 |  |
| pixel_hash | VARCHAR(64) | 否 |  |
| byte_size | INTEGER | 否 |  |
| original_byte_size | INTEGER | 否 |  |
| pixel_byte_size | INTEGER | 否 |  |
| metadata_json | TEXT | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| authorization_note | VARCHAR(1000) | 否 |  |
| authorized_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| withdrawn_by | INTEGER | 是 | → hoimsystem_users.user_id |
| withdrawn_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| withdrawal_note | VARCHAR(1000) | 否 |  |
| purged_by | INTEGER | 是 | → hoimsystem_users.user_id |
| purged_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| purge_note | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_infection_case_review

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| review_id | VARCHAR(36) | 否 | PK |
| case_id | VARCHAR(36) | 否 | → hoimsystem_infection_case.case_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| definition_id | VARCHAR(36) | 否 | → hoimsystem_ai_infection_definition.definition_id |
| original_content_hash | VARCHAR(64) | 否 |  |
| definition_content_hash | VARCHAR(64) | 否 |  |
| definition_governance_hash | VARCHAR(64) | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis | TEXT | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_basis | TEXT | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_infection_definition

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| definition_id | VARCHAR(36) | 否 | PK |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis | TEXT | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_basis | TEXT | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_infection_local_profile

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| profile_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(40) | 否 |  |
| implementation_hash | VARCHAR(64) | 否 |  |
| directory_hash | VARCHAR(64) | 否 |  |
| author_epoch_hash | VARCHAR(64) | 否 |  |
| reviewer_epoch_hash | VARCHAR(64) | 是 |  |
| parameters_review | VARCHAR(20) | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis | TEXT | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_basis | TEXT | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_infection_local_selection

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| feature_key | VARCHAR(64) | 否 | PK, → hoimsystem_ai_feature_config.feature_key |
| profile_id | VARCHAR(36) | 是 | → hoimsystem_ai_infection_local_profile.profile_id |
| revision | INTEGER | 否 |  |
| feature_revision | INTEGER | 否 |  |
| config_hash | VARCHAR(64) | 否 |  |
| writer_epoch_hash | VARCHAR(64) | 否 |  |
| updated_by | INTEGER | 否 | → hoimsystem_users.user_id |
| updated_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| change_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_infection_purpose_grant

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| grant_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| user_id | INTEGER | 否 | → hoimsystem_users.user_id |
| purpose | VARCHAR(40) | 否 |  |
| valid_from | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| valid_to | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis | TEXT | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_basis | TEXT | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_infection_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| scenario_id | VARCHAR(36) | 否 | → hoimsystem_ai_infection_scenario.scenario_id |
| snapshot_id | VARCHAR(36) | 否 | → hoimsystem_ai_infection_snapshot.snapshot_id |
| profile_id | VARCHAR(36) | 否 | → hoimsystem_ai_infection_local_profile.profile_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| preview | INTEGER | 否 |  |
| requester_epoch_hash | VARCHAR(64) | 否 |  |
| configuration_hash | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| scenario_content_hash | VARCHAR(64) | 否 |  |
| scenario_governance_hash | VARCHAR(64) | 否 |  |
| profile_content_hash | VARCHAR(64) | 否 |  |
| profile_governance_hash | VARCHAR(64) | 否 |  |
| recipe_hash | VARCHAR(64) | 否 |  |
| implementation_hash | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| source_json | TEXT | 否 |  |
| source_hash | VARCHAR(64) | 否 |  |
| source_bytes | INTEGER | 否 |  |
| result_json | TEXT | 是 |  |
| result_hash | VARCHAR(64) | 是 |  |
| result_bytes | INTEGER | 是 |  |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| accept_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| accepted_lease | VARCHAR(36) | 是 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_infection_scenario

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| scenario_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(48) | 否 |  |
| snapshot_id | VARCHAR(36) | 否 | → hoimsystem_ai_infection_snapshot.snapshot_id |
| source_id | VARCHAR(95) | 否 |  |
| source_private_hash | VARCHAR(64) | 否 |  |
| source_public_hash | VARCHAR(64) | 否 |  |
| source_witness_hash | VARCHAR(64) | 否 |  |
| department_ids_json | TEXT | 否 |  |
| directory_hash | VARCHAR(64) | 否 |  |
| author_epoch_hash | VARCHAR(64) | 否 |  |
| reviewer_epoch_hash | VARCHAR(64) | 是 |  |
| plan_hash | VARCHAR(64) | 否 |  |
| recipe_hash | VARCHAR(64) | 否 |  |
| implementation_hash | VARCHAR(64) | 否 |  |
| parameters_review | VARCHAR(20) | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis | TEXT | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_basis | TEXT | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoke_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_infection_snapshot

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| snapshot_id | VARCHAR(36) | 否 | PK |
| definition_id | VARCHAR(36) | 否 | → hoimsystem_ai_infection_definition.definition_id |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| schema_version | VARCHAR(40) | 否 |  |
| captured_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| scope_json | TEXT | 否 |  |
| private_json | TEXT | 否 |  |
| private_hash | VARCHAR(64) | 否 |  |
| public_json | TEXT | 否 |  |
| public_hash | VARCHAR(64) | 否 |  |
| witness_json | TEXT | 否 |  |
| witness_hash | VARCHAR(64) | 否 |  |
| mapping_key | BYTEA | 否 |  |

## hoimsystem_ai_infection_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_inventory_native_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_record_id | VARCHAR(36) | 否 | PK |
| source_kind | VARCHAR(32) | 否 |  |
| item_kind | VARCHAR(20) | 否 | → hoimsystem_ai_supply_unit_definition.item_kind |
| item_id | INTEGER | 否 | → hoimsystem_ai_supply_unit_definition.item_id |
| scope | VARCHAR(32) | 否 | → hoimsystem_ai_supply_unit_definition.scope |
| unit_definition_id | VARCHAR(36) | 是 | → hoimsystem_ai_supply_unit_definition.unit_definition_id |
| date_from | VARCHAR(10) | 是 |  |
| date_to | VARCHAR(10) | 是 |  |
| timezone | VARCHAR(100) | 是 |  |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_inventory_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| scenario_id | VARCHAR(36) | 否 | → hoimsystem_ai_inventory_scenario.scenario_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_inventory_scenario

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| scenario_id | VARCHAR(36) | 否 | PK |
| item_kind | VARCHAR(20) | 否 | → hoimsystem_ai_supply_unit_definition.item_kind |
| item_id | INTEGER | 否 | → hoimsystem_ai_supply_unit_definition.item_id |
| scope | VARCHAR(32) | 否 | → hoimsystem_ai_supply_unit_definition.scope |
| unit_definition_id | VARCHAR(36) | 否 | → hoimsystem_ai_supply_unit_definition.unit_definition_id |
| observation_source_id | VARCHAR(36) | 否 | → hoimsystem_ai_inventory_native_source.source_record_id |
| quantity_scenario_source_id | VARCHAR(36) | 否 | → hoimsystem_ai_inventory_native_source.source_record_id |
| schema_version | VARCHAR(48) | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_inventory_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_knowledge_document

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| document_id | VARCHAR(36) | 否 | PK |
| title | VARCHAR(200) | 否 |  |
| version | VARCHAR(80) | 否 |  |
| source_uri | VARCHAR(2000) | 否 |  |
| source_kind | VARCHAR(40) | 是 |  |
| source_reference_id | INTEGER | 是 |  |
| source_snapshot_hash | VARCHAR(64) | 是 |  |
| category | VARCHAR(40) | 否 |  |
| content | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| feature_keys_json | TEXT | 否 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| status | VARCHAR(24) | 否 |  |
| effective_from | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| effective_to | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_lab_mapping

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| mapping_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(40) | 否 |  |
| source_namespace | VARCHAR(120) | 否 |  |
| code_system | VARCHAR(80) | 否 |  |
| code | VARCHAR(80) | 否 |  |
| unit | VARCHAR(40) | 是 |  |
| method | VARCHAR(100) | 否 |  |
| specimen_type | VARCHAR(80) | 否 |  |
| value_kind | VARCHAR(24) | 否 |  |
| analyte_key | VARCHAR(64) | 否 |  |
| identity_hash | VARCHAR(64) | 否 |  |
| published_key | VARCHAR(64) | 是 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| published_by | INTEGER | 是 | → hoimsystem_users.user_id |
| published_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_note | VARCHAR(2000) | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_news2_assessment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| assessment_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| window_id | VARCHAR(36) | 否 | → hoimsystem_ai_observation_window.window_id |
| window_content_hash | VARCHAR(64) | 否 |  |
| point_id | VARCHAR(36) | 否 | → hoimsystem_inpatient_observation.observation_id |
| point_content_hash | VARCHAR(64) | 否 |  |
| rule_profile_id | VARCHAR(36) | 否 | → hoimsystem_ai_risk_rule_profile.rule_profile_id |
| rule_profile_content_hash | VARCHAR(64) | 否 |  |
| recipe_digest | VARCHAR(64) | 否 |  |
| observed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_observation_window

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| window_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| start_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| end_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| schema_version | VARCHAR(40) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_operations_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_id | VARCHAR(36) | 否 | PK |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| assembled_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| member_bindings_json | TEXT | 否 |  |
| member_bindings_hash | VARCHAR(64) | 否 |  |
| private_json | TEXT | 否 |  |
| private_hash | VARCHAR(64) | 否 |  |
| public_json | TEXT | 否 |  |
| public_hash | VARCHAR(64) | 否 |  |
| source_count | INTEGER | 否 |  |
| creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| revocation_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_operations_original

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| original_id | VARCHAR(36) | 否 | PK |
| identity_json | TEXT | 否 |  |
| content_text | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| raw_text_sha256 | VARCHAR(64) | 否 |  |
| raw_bytes_length | INTEGER | 否 |  |
| codepoint_length | INTEGER | 否 |  |
| captured_by | INTEGER | 否 | → hoimsystem_users.user_id |
| captured_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| revocation_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_operations_release

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| release_id | VARCHAR(36) | 否 | PK |
| original_id | VARCHAR(36) | 否 | → hoimsystem_ai_operations_original.original_id |
| original_content_hash | VARCHAR(64) | 否 | → hoimsystem_ai_operations_original.content_hash |
| original_captured_by | INTEGER | 否 | → hoimsystem_ai_operations_original.captured_by |
| draft_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| review_decision | VARCHAR(16) | 是 |  |
| privacy_reviewed | INTEGER | 是 |  |
| faithfulness_reviewed | INTEGER | 是 |  |
| applicability_reviewed | INTEGER | 是 |  |
| model_processing_allowed | INTEGER | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis | TEXT | 否 |  |
| review_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| published_review_json | TEXT | 是 |  |
| published_review_hash | VARCHAR(64) | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| revocation_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_operations_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| schema_version | VARCHAR(48) | 否 |  |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_operations_case.case_id |
| case_requested_by | INTEGER | 否 | → hoimsystem_ai_operations_case.requested_by |
| case_private_hash | VARCHAR(64) | 否 | → hoimsystem_ai_operations_case.private_hash |
| case_public_hash | VARCHAR(64) | 否 | → hoimsystem_ai_operations_case.public_hash |
| case_membership_hash | VARCHAR(64) | 否 |  |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| actor_token_invalid_before | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| objective | VARCHAR(40) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| source_json | TEXT | 否 |  |
| source_bytes | INTEGER | 否 |  |
| source_projection_hash | VARCHAR(64) | 否 |  |
| prompt_id | VARCHAR(36) | 是 | → hoimsystem_ai_prompt_version.prompt_id |
| prompt_version | INTEGER | 否 |  |
| prompt_snapshot_json | TEXT | 否 |  |
| prompt_snapshot_hash | VARCHAR(64) | 否 |  |
| provider_id | INTEGER | 否 | → hoimsystem_ai_provider.provider_id |
| provider_revision | INTEGER | 否 |  |
| config_revision | INTEGER | 否 |  |
| execution_snapshot_json | TEXT | 否 |  |
| execution_snapshot_hash | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| run_header_hash | VARCHAR(64) | 否 |  |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| claim_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| dispatch_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_operations_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_operations_run_artifact.run_id |
| schema_version | VARCHAR(48) | 否 |  |
| lease_token | VARCHAR(36) | 否 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| result_hash | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 | → hoimsystem_ai_operations_run_artifact.source_binding_hash |
| instructions_digest | VARCHAR(64) | 否 | → hoimsystem_ai_operations_run_artifact.instructions_digest |
| accept_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_operations_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_patient_grant

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| grant_id | INTEGER | 否 | PK |
| user_id | INTEGER | 否 | → hoimsystem_users.user_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| category | VARCHAR(40) | 否 |  |
| reason | VARCHAR(500) | 否 |  |
| expires_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| revoked | INTEGER | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_prompt_version

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| prompt_id | VARCHAR(36) | 否 | PK |
| feature_key | VARCHAR(64) | 否 |  |
| version | INTEGER | 否 |  |
| task_prompt | TEXT | 否 |  |
| change_note | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_provider

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| provider_id | INTEGER | 否 | PK |
| name | VARCHAR(80) | 否 |  |
| kind | VARCHAR(24) | 否 |  |
| api_base | VARCHAR(1000) | 否 |  |
| model | VARCHAR(160) | 否 |  |
| api_key_encrypted | TEXT | 否 |  |
| api_key_env | VARCHAR(100) | 否 |  |
| enabled | INTEGER | 否 |  |
| allows_patient_data | INTEGER | 否 |  |
| timeout_seconds | INTEGER | 否 |  |
| max_attempts | INTEGER | 否 |  |
| max_output_tokens | INTEGER | 否 |  |
| temperature | NUMERIC(4, 3) | 否 |  |
| supported_features_json | TEXT | 否 |  |
| validation_report | TEXT | 否 |  |
| validated_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revision | INTEGER | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_qsofa_assessment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| assessment_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| window_id | VARCHAR(36) | 否 | → hoimsystem_ai_observation_window.window_id |
| window_content_hash | VARCHAR(64) | 否 |  |
| point_id | VARCHAR(36) | 否 | → hoimsystem_inpatient_observation.observation_id |
| point_content_hash | VARCHAR(64) | 否 |  |
| rule_profile_id | VARCHAR(36) | 否 | → hoimsystem_ai_risk_rule_profile.rule_profile_id |
| rule_profile_content_hash | VARCHAR(64) | 否 |  |
| recipe_digest | VARCHAR(64) | 否 |  |
| evaluation_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_rca_evidence_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_id | VARCHAR(36) | 否 | PK |
| event_id | INTEGER | 否 | → hoimsystem_adverse_event.event_id, → hoimsystem_ai_rca_purpose_grant.event_id, → hoimsystem_ai_rca_purpose_grant.event_id |
| patient_id_at_capture | INTEGER | 是 | → hoimsystem_patient.patient_id |
| event_grant_id | VARCHAR(36) | 否 | → hoimsystem_ai_rca_purpose_grant.grant_id, → hoimsystem_ai_rca_purpose_grant.grant_id |
| patient_grant_id | VARCHAR(36) | 是 | → hoimsystem_ai_rca_purpose_grant.grant_id, → hoimsystem_ai_rca_purpose_grant.grant_id |
| case_json | TEXT | 否 |  |
| json_bytes | INTEGER | 否 |  |
| member_count | INTEGER | 否 |  |
| collection_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_ai_rca_purpose_grant.grantee_id, → hoimsystem_ai_rca_purpose_grant.grantee_id, → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| provenance_review | VARCHAR(20) | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | VARCHAR(1000) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| reviewed_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoked_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_rca_evidence_original

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| original_id | VARCHAR(36) | 否 | PK |
| event_id | INTEGER | 否 | → hoimsystem_adverse_event.event_id |
| patient_id_at_capture | INTEGER | 是 | → hoimsystem_patient.patient_id |
| legacy_rca_id | INTEGER | 是 | → hoimsystem_adverse_event_rca.rca_id |
| origin_kind | VARCHAR(32) | 否 |  |
| original_json | TEXT | 否 |  |
| json_bytes | INTEGER | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_review | VARCHAR(20) | 否 |  |
| faithfulness_review | VARCHAR(20) | 否 |  |
| provenance_review | VARCHAR(20) | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | VARCHAR(1000) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| reviewed_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| revoked_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_rca_evidence_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_rca_evidence_case.case_id |
| event_id | INTEGER | 否 | → hoimsystem_adverse_event.event_id, → hoimsystem_ai_rca_purpose_grant.event_id, → hoimsystem_ai_rca_purpose_grant.event_id |
| patient_id_at_capture | INTEGER | 是 | → hoimsystem_patient.patient_id |
| requested_by | INTEGER | 否 | → hoimsystem_ai_rca_purpose_grant.grantee_id, → hoimsystem_ai_rca_purpose_grant.grantee_id, → hoimsystem_users.user_id |
| event_grant_id | VARCHAR(36) | 否 | → hoimsystem_ai_rca_purpose_grant.grant_id, → hoimsystem_ai_rca_purpose_grant.grant_id |
| patient_grant_id | VARCHAR(36) | 是 | → hoimsystem_ai_rca_purpose_grant.grant_id, → hoimsystem_ai_rca_purpose_grant.grant_id |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| actor_token_invalid_before | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| source_json | TEXT | 否 |  |
| source_bytes | INTEGER | 否 |  |
| binding_json | TEXT | 否 |  |
| binding_bytes | INTEGER | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| source_hash | VARCHAR(64) | 否 |  |
| binding_hash | VARCHAR(64) | 否 |  |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| claim_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| claim_lease | VARCHAR(36) | 是 |  |
| claimed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| dispatch_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| dispatched_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_rca_evidence_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_rca_evidence_run_artifact.run_id, → hoimsystem_ai_rca_evidence_run_artifact.run_id, → hoimsystem_ai_rca_evidence_run_artifact.run_id |
| schema_version | VARCHAR(48) | 否 |  |
| source_hash | VARCHAR(64) | 否 | → hoimsystem_ai_rca_evidence_run_artifact.source_hash |
| instructions_digest | VARCHAR(64) | 否 | → hoimsystem_ai_rca_evidence_run_artifact.instructions_digest |
| accepted_lease | VARCHAR(36) | 否 | → hoimsystem_ai_rca_evidence_run_artifact.claim_lease |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| result_hash | VARCHAR(64) | 否 |  |
| accept_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_rca_purpose_grant

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| grant_id | VARCHAR(36) | 否 | PK |
| event_id | INTEGER | 否 | → hoimsystem_adverse_event.event_id |
| patient_id_at_grant | INTEGER | 是 | → hoimsystem_patient.patient_id |
| grantee_id | INTEGER | 否 | → hoimsystem_users.user_id |
| permission_kind | VARCHAR(40) | 否 |  |
| purpose | VARCHAR(32) | 否 |  |
| grant_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| issued_by | INTEGER | 否 | → hoimsystem_users.user_id |
| issued_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| valid_until | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| revoked_audit_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_research_cohort_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_id | VARCHAR(36) | 否 | PK |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| schema_version | VARCHAR(48) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| scope_binding_hash | VARCHAR(64) | 否 |  |
| member_manifest_hash | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_research_cohort_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_cohort_case.case_id |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| source_bytes | INTEGER | 否 |  |
| source_json | TEXT | 否 |  |
| source_projection_hash | VARCHAR(64) | 否 |  |
| source_binding_json | TEXT | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| prompt_id | VARCHAR(36) | 是 | → hoimsystem_ai_prompt_version.prompt_id |
| prompt_version | INTEGER | 否 |  |
| prompt_snapshot_json | TEXT | 否 |  |
| prompt_snapshot_hash | VARCHAR(64) | 否 |  |
| provider_id | INTEGER | 否 | → hoimsystem_ai_provider.provider_id |
| provider_revision | INTEGER | 否 |  |
| config_revision | INTEGER | 否 |  |
| execution_snapshot_json | TEXT | 否 |  |
| execution_snapshot_hash | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| dispatch_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_research_cohort_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_research_cohort_run_artifact.run_id |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_cohort_case.case_id |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| schema_version | VARCHAR(48) | 否 |  |
| lease_token | VARCHAR(36) | 否 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| accept_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_research_patient_authorization

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| authorization_id | VARCHAR(36) | 否 | PK |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| schema_version | VARCHAR(48) | 否 |  |
| authorization_kind | VARCHAR(24) | 否 |  |
| access_basis | VARCHAR(24) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| valid_from | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| valid_until | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| authorization_review_status | VARCHAR(24) | 否 |  |
| authorization_reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| authorization_review_basis | TEXT | 否 |  |
| authorization_reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_research_project_acl

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| acl_id | VARCHAR(36) | 否 | PK |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| user_id | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| permission | VARCHAR(20) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| valid_from | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| valid_until | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_research_study_scope

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| scope_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(48) | 否 |  |
| scope_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| valid_from | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| valid_until | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| authorization_review_status | VARCHAR(24) | 否 |  |
| authorization_reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| authorization_review_basis | TEXT | 否 |  |
| authorization_reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_research_variable_batch

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| batch_id | VARCHAR(36) | 否 | PK |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| dictionary_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_variable_dictionary.dictionary_id |
| snapshot_json | TEXT | 否 |  |
| projection_json | TEXT | 否 |  |
| identity_key | BYTEA | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| projection_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| member_manifest_hash | VARCHAR(64) | 否 |  |
| scope_content_hash | VARCHAR(64) | 否 |  |
| scope_governance_hash | VARCHAR(64) | 否 |  |
| dictionary_content_hash | VARCHAR(64) | 否 |  |
| dictionary_governance_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| last_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | TEXT | 否 |  |

## hoimsystem_ai_research_variable_dictionary

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| dictionary_id | VARCHAR(36) | 否 | PK |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| dictionary_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| scope_content_hash | VARCHAR(64) | 否 |  |
| scope_governance_hash | VARCHAR(64) | 否 |  |
| definition_review_status | VARCHAR(24) | 否 |  |
| definition_reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| definition_reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| definition_review_basis | TEXT | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| last_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | TEXT | 否 |  |

## hoimsystem_ai_research_variable_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| batch_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_variable_batch.batch_id |
| scope_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_study_scope.scope_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| task_acl_id | VARCHAR(36) | 否 | → hoimsystem_ai_research_project_acl.acl_id |
| actor_role | VARCHAR(32) | 否 |  |
| actor_token_invalid_before | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| source_json | TEXT | 否 |  |
| source_bytes | INTEGER | 否 |  |
| binding_json | TEXT | 否 |  |
| binding_bytes | INTEGER | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| source_hash | VARCHAR(64) | 否 |  |
| binding_hash | VARCHAR(64) | 否 |  |
| batch_content_hash | VARCHAR(64) | 否 |  |
| scope_content_hash | VARCHAR(64) | 否 |  |
| scope_governance_hash | VARCHAR(64) | 否 |  |
| request_authorization_hash | VARCHAR(64) | 否 |  |
| create_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| claim_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| claim_lease | VARCHAR(36) | 是 |  |
| claimed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| dispatch_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| dispatched_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_research_variable_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_research_variable_run_artifact.run_id, → hoimsystem_ai_research_variable_run_artifact.run_id, → hoimsystem_ai_research_variable_run_artifact.run_id |
| schema_version | VARCHAR(48) | 否 |  |
| source_hash | VARCHAR(64) | 否 | → hoimsystem_ai_research_variable_run_artifact.source_hash |
| instructions_digest | VARCHAR(64) | 否 | → hoimsystem_ai_research_variable_run_artifact.instructions_digest |
| accepted_lease | VARCHAR(36) | 否 | → hoimsystem_ai_research_variable_run_artifact.claim_lease |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| result_hash | VARCHAR(64) | 否 |  |
| accept_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_research_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_review_excerpt

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| excerpt_id | VARCHAR(36) | 否 | PK |
| review_id | INTEGER | 否 | → hoimsystem_review.review_id |
| version | INTEGER | 否 |  |
| source_hash | VARCHAR(64) | 否 |  |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| redacted_text | TEXT | 否 |  |
| text_hash | VARCHAR(64) | 否 |  |
| change_note | VARCHAR(1000) | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| privacy_checked | INTEGER | 否 |  |
| faithfulness_checked | INTEGER | 否 |  |
| review_note | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| retired_by | INTEGER | 是 | → hoimsystem_users.user_id |
| retired_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_risk_rule_profile

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| rule_profile_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(40) | 否 |  |
| rule_id | VARCHAR(80) | 否 |  |
| recipe_digest | VARCHAR(64) | 否 |  |
| policy_digest | VARCHAR(64) | 否 |  |
| identity_hash | VARCHAR(64) | 否 |  |
| published_key | VARCHAR(64) | 是 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(24) | 否 |  |
| revision | INTEGER | 否 |  |
| published_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| published_by | INTEGER | 是 | → hoimsystem_users.user_id |
| review_note | VARCHAR(2000) | 否 |  |
| review_evidence_reference | VARCHAR(2000) | 否 |  |
| implementation_terms_confirmed | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_roster_plan

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| plan_id | VARCHAR(36) | 否 | PK |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| schema_version | VARCHAR(48) | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_roster_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| plan_id | VARCHAR(36) | 否 | → hoimsystem_ai_roster_plan.plan_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_roster_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_record_id | VARCHAR(36) | 否 | PK |
| source_kind | VARCHAR(32) | 否 |  |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| schema_version | VARCHAR(40) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_run

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK |
| feature_key | VARCHAR(64) | 否 |  |
| provider_id | INTEGER | 是 | → hoimsystem_ai_provider.provider_id |
| provider_revision | INTEGER | 是 |  |
| prompt_version | INTEGER | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| encounter_ref | VARCHAR(64) | 是 |  |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| status | VARCHAR(24) | 否 |  |
| preview | INTEGER | 否 |  |
| input_json | TEXT | 否 |  |
| result_json | TEXT | 否 |  |
| evidence_json | TEXT | 否 |  |
| context_metadata_json | TEXT | 否 |  |
| error_code | VARCHAR(80) | 是 |  |
| error_message | VARCHAR(500) | 是 |  |
| input_tokens | INTEGER | 是 |  |
| output_tokens | INTEGER | 是 |  |
| latency_ms | INTEGER | 是 |  |
| start_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| lease_token | VARCHAR(36) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| finish_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_satisfaction_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(48) | 否 |  |
| scope_kind | VARCHAR(32) | 否 |  |
| doctor_ids_json | TEXT | 否 |  |
| date_from | DATE | 否 |  |
| date_to | DATE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_satisfaction_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| case_id | VARCHAR(36) | 否 | → hoimsystem_ai_satisfaction_case.case_id |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| prompt_hash | VARCHAR(64) | 否 |  |
| context_digest | VARCHAR(64) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 是 |  |
| result_hash | VARCHAR(64) | 是 |  |
| result_bytes | INTEGER | 是 |  |
| receipt_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| accepted_lease | VARCHAR(36) | 是 |  |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ai_satisfaction_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_sofa_assessment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| assessment_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| rule_profile_id | VARCHAR(36) | 否 | → hoimsystem_ai_risk_rule_profile.rule_profile_id |
| rule_profile_content_hash | VARCHAR(64) | 否 |  |
| recipe_digest | VARCHAR(64) | 否 |  |
| policy_digest | VARCHAR(64) | 否 |  |
| manifest_digest | VARCHAR(64) | 否 |  |
| period_start | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| period_end | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| evaluation_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| projection_json | TEXT | 否 |  |
| projection_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_sofa_change_assessment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| change_assessment_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| current_assessment_id | VARCHAR(36) | 否 | → hoimsystem_ai_sofa_assessment.assessment_id |
| baseline_assessment_id | VARCHAR(36) | 是 | → hoimsystem_ai_sofa_assessment.assessment_id |
| infection_source_id | VARCHAR(36) | 否 | → hoimsystem_inpatient_infection_episode_source.support_source_id |
| evaluation_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| projection_json | TEXT | 否 |  |
| projection_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_sofa_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_supply_daily_quantity

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_record_id | VARCHAR(36) | 否 | PK |
| target | VARCHAR(40) | 否 |  |
| business_date | VARCHAR(10) | 否 |  |
| day_start_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| day_end_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| observed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| unit_definition_id | VARCHAR(36) | 是 | → hoimsystem_ai_supply_unit_definition.unit_definition_id |
| item_kind | VARCHAR(20) | 否 | → hoimsystem_ai_supply_unit_definition.item_kind |
| item_id | INTEGER | 否 | → hoimsystem_ai_supply_unit_definition.item_id |
| scope | VARCHAR(32) | 否 | → hoimsystem_ai_supply_unit_definition.scope |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_supply_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| series_id | VARCHAR(36) | 否 | → hoimsystem_ai_supply_series.series_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_supply_series

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| series_id | VARCHAR(36) | 否 | PK |
| item_kind | VARCHAR(20) | 否 | → hoimsystem_ai_supply_unit_definition.item_kind |
| item_id | INTEGER | 否 | → hoimsystem_ai_supply_unit_definition.item_id |
| scope | VARCHAR(32) | 否 | → hoimsystem_ai_supply_unit_definition.scope |
| unit_definition_id | VARCHAR(36) | 否 | → hoimsystem_ai_supply_unit_definition.unit_definition_id |
| schema_version | VARCHAR(48) | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_supply_unit_definition

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| unit_definition_id | VARCHAR(36) | 否 | PK |
| item_kind | VARCHAR(20) | 否 |  |
| item_id | INTEGER | 否 |  |
| scope | VARCHAR(32) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_person_account

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| binding_id | VARCHAR(36) | 否 | PK |
| resource_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_resource.resource_id |
| resource_kind | VARCHAR(16) | 否 | → hoimsystem_ai_surgery_resource.resource_kind |
| user_id | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_pool

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| pool_id | VARCHAR(36) | 否 | PK |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_pool_membership

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| membership_id | VARCHAR(36) | 否 | PK |
| pool_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_pool.pool_id |
| resource_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_resource.resource_id |
| pair_key | VARCHAR(64) | 否 |  |
| active_pair_key | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_protected_witness

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_record_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_surgery_source.source_record_id |
| source_kind | VARCHAR(48) | 否 | → hoimsystem_ai_surgery_source.source_kind |
| witness_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_resource

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| resource_id | VARCHAR(36) | 否 | PK |
| resource_kind | VARCHAR(16) | 否 |  |
| equipment_id | INTEGER | 是 | → hoimsystem_equipment.equipment_id |
| cssd_instrument_id | INTEGER | 是 | → hoimsystem_cssd_instrument.instrument_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_room_alias

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| alias_id | VARCHAR(36) | 否 | PK |
| resource_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_resource.resource_id |
| resource_kind | VARCHAR(16) | 否 | → hoimsystem_ai_surgery_resource.resource_kind |
| alias_scope | VARCHAR(24) | 否 |  |
| alias_namespace | VARCHAR(80) | 是 |  |
| legacy_schedule_id | VARCHAR(36) | 是 | → hoimsystem_surgery_schedule.schedule_id |
| raw_text_hash | VARCHAR(64) | 否 |  |
| alias_key | VARCHAR(64) | 否 |  |
| active_alias_key | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| scenario_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_scenario.scenario_id |
| lease_token | VARCHAR(36) | 否 |  |
| schema_version | VARCHAR(48) | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_ai_surgery_scenario

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| scenario_id | VARCHAR(36) | 否 | PK |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| pool_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_pool.pool_id |
| schema_version | VARCHAR(48) | 否 |  |
| as_of | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| collection_digest | VARCHAR(64) | 否 |  |
| projection_json | TEXT | 是 |  |
| projection_hash | VARCHAR(64) | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_ai_surgery_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| source_record_id | VARCHAR(36) | 否 | PK |
| source_kind | VARCHAR(48) | 否 |  |
| pool_id | VARCHAR(36) | 否 | → hoimsystem_ai_surgery_pool.pool_id |
| resource_id | VARCHAR(36) | 是 | → hoimsystem_ai_surgery_resource.resource_id |
| application_id | VARCHAR(36) | 是 | → hoimsystem_surgery_application.application_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| professional_status | VARCHAR(16) | 否 |  |
| signed_by_doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| signed_by_user_id | INTEGER | 是 | → hoimsystem_users.user_id |
| signed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_basis_note | TEXT | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| reviewed_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| parent_binding_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_ai_surgery_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_training_lesson

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| lesson_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(64) | 否 |  |
| title | VARCHAR(300) | 否 |  |
| version_label | VARCHAR(300) | 否 |  |
| private_json | TEXT | 否 |  |
| public_json | TEXT | 否 |  |
| references_json | TEXT | 否 |  |
| reference_ids_json | TEXT | 否 |  |
| reference_ids_hash | VARCHAR(64) | 否 |  |
| reference_ids_bytes | INTEGER | 否 |  |
| reference_state_hash | VARCHAR(64) | 否 |  |
| private_hash | VARCHAR(64) | 否 |  |
| public_hash | VARCHAR(64) | 否 |  |
| references_hash | VARCHAR(64) | 否 |  |
| private_bytes | INTEGER | 否 |  |
| public_bytes | INTEGER | 否 |  |
| references_bytes | INTEGER | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| author_role | VARCHAR(32) | 否 |  |
| author_epoch | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| revocation_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_training_review

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| review_id | VARCHAR(36) | 否 | PK |
| lesson_id | VARCHAR(36) | 否 | → hoimsystem_ai_training_lesson.lesson_id |
| lesson_private_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_lesson.private_hash |
| lesson_public_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_lesson.public_hash |
| lesson_references_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_lesson.references_hash |
| review_json | TEXT | 否 |  |
| review_hash | VARCHAR(64) | 否 |  |
| reviewed_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewer_role | VARCHAR(32) | 否 |  |
| reviewer_epoch | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| review_decision | VARCHAR(16) | 否 |  |
| synthetic_material_checked | INTEGER | 否 |  |
| answer_key_checked | INTEGER | 否 |  |
| reference_applicability_checked | INTEGER | 否 |  |
| model_processing_allowed | INTEGER | 否 |  |
| creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoke_reason | VARCHAR(1000) | 否 |  |
| revocation_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_training_run_artifact

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_run.run_id |
| schema_version | VARCHAR(64) | 否 |  |
| submission_id | VARCHAR(36) | 否 | → hoimsystem_ai_training_submission.submission_id |
| review_id | VARCHAR(36) | 否 | → hoimsystem_ai_training_review.review_id |
| lesson_id | VARCHAR(36) | 否 | → hoimsystem_ai_training_review.lesson_id |
| review_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.review_hash |
| lesson_private_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.lesson_private_hash |
| lesson_public_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.lesson_public_hash |
| lesson_references_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.lesson_references_hash |
| requested_by | INTEGER | 否 | → hoimsystem_users.user_id |
| actor_role | VARCHAR(32) | 否 |  |
| actor_epoch | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| submission_hash | VARCHAR(64) | 否 |  |
| feedback_hash | VARCHAR(64) | 否 |  |
| reference_state_hash | VARCHAR(64) | 否 |  |
| lesson_creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| review_creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| submission_creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| objective | VARCHAR(40) | 否 |  |
| source_binding_json | TEXT | 否 |  |
| source_binding_hash | VARCHAR(64) | 否 |  |
| source_json | TEXT | 否 |  |
| source_bytes | INTEGER | 否 |  |
| source_projection_hash | VARCHAR(64) | 否 |  |
| prompt_id | VARCHAR(36) | 是 | → hoimsystem_ai_prompt_version.prompt_id |
| prompt_version | INTEGER | 否 |  |
| prompt_snapshot_json | TEXT | 否 |  |
| prompt_snapshot_hash | VARCHAR(64) | 否 |  |
| provider_id | INTEGER | 否 | → hoimsystem_ai_provider.provider_id |
| provider_revision | INTEGER | 否 |  |
| config_revision | INTEGER | 否 |  |
| execution_snapshot_json | TEXT | 否 |  |
| execution_snapshot_hash | VARCHAR(64) | 否 |  |
| instructions_digest | VARCHAR(64) | 否 |  |
| input_hash | VARCHAR(64) | 否 |  |
| evidence_hash | VARCHAR(64) | 否 |  |
| metadata_hash | VARCHAR(64) | 否 |  |
| run_header_hash | VARCHAR(64) | 否 |  |
| created_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |
| claim_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| claimed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| lease_token | VARCHAR(36) | 是 |  |
| dispatch_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |
| usage_event_id | INTEGER | 是 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_training_run_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| run_id | VARCHAR(36) | 否 | PK, → hoimsystem_ai_training_run_artifact.run_id |
| schema_version | VARCHAR(64) | 否 |  |
| lease_token | VARCHAR(36) | 否 | → hoimsystem_ai_training_run_artifact.lease_token |
| accepted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| result_json | TEXT | 否 |  |
| result_bytes | INTEGER | 否 |  |
| result_hash | VARCHAR(64) | 否 |  |
| source_projection_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_run_artifact.source_projection_hash |
| instructions_digest | VARCHAR(64) | 否 | → hoimsystem_ai_training_run_artifact.instructions_digest |
| accept_audit_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_training_submission

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| submission_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(64) | 否 |  |
| review_id | VARCHAR(36) | 否 | → hoimsystem_ai_training_review.review_id |
| lesson_id | VARCHAR(36) | 否 | → hoimsystem_ai_training_review.lesson_id |
| review_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.review_hash |
| lesson_private_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.lesson_private_hash |
| lesson_public_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.lesson_public_hash |
| lesson_references_hash | VARCHAR(64) | 否 | → hoimsystem_ai_training_review.lesson_references_hash |
| actor_id | INTEGER | 否 | → hoimsystem_users.user_id |
| actor_role | VARCHAR(32) | 否 |  |
| actor_epoch | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| submitted_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| submission_json | TEXT | 否 |  |
| submission_hash | VARCHAR(64) | 否 |  |
| submission_bytes | INTEGER | 否 |  |
| feedback_json | TEXT | 否 |  |
| feedback_hash | VARCHAR(64) | 否 |  |
| feedback_bytes | INTEGER | 否 |  |
| scoring_method | VARCHAR(64) | 否 |  |
| question_count | INTEGER | 否 |  |
| matching_count | INTEGER | 否 |  |
| differing_count | INTEGER | 否 |  |
| unanswered_count | INTEGER | 否 |  |
| creation_event_id | INTEGER | 否 | → hoimsystem_ai_audit_event.event_id |

## hoimsystem_ai_training_write_gate

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gate_id | INTEGER | 否 | PK |
| revision | INTEGER | 否 |  |

## hoimsystem_ai_vasoactive_drug_mapping

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| mapping_id | VARCHAR(36) | 否 | PK |
| schema_version | VARCHAR(48) | 否 |  |
| source_namespace | VARCHAR(120) | 否 |  |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| identity_hash | VARCHAR(64) | 否 |  |
| published_key | VARCHAR(64) | 是 |  |
| drug_key | VARCHAR(32) | 否 |  |
| active_moiety_basis | VARCHAR(16) | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| published_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| published_by | INTEGER | 是 | → hoimsystem_users.user_id |
| review_note | VARCHAR(2000) | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_anesthesia_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | VARCHAR(36) | 否 | PK |
| schedule_id | VARCHAR(36) | 是 | → hoimsystem_surgery_schedule.schedule_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| anesthesiologist_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| enter_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| consciousness | VARCHAR(10) | 是 |  |
| preop_bp | VARCHAR(20) | 是 |  |
| preop_hr | INTEGER | 是 |  |
| preop_spo2 | FLOAT | 是 |  |
| anesthesia_method | VARCHAR(50) | 是 |  |
| induction_drugs | VARCHAR(200) | 是 |  |
| maintenance_drugs | VARCHAR(200) | 是 |  |
| intraop_bp | VARCHAR(100) | 是 |  |
| intraop_hr | VARCHAR(100) | 是 |  |
| blood_loss | FLOAT | 是 |  |
| urine_output | FLOAT | 是 |  |
| fluid_input | FLOAT | 是 |  |
| extubation_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| leave_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| postop_consciousness | VARCHAR(10) | 是 |  |
| complications | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_antibiotic_approval

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| approval_id | VARCHAR(36) | 否 | PK |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| prescription_id | VARCHAR(36) | 是 | → hoimsystem_prescription.prescription_id |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| reason | VARCHAR(300) | 否 |  |
| status | INTEGER | 否 |  |
| reviewer_id | INTEGER | 是 | → hoimsystem_users.user_id |
| review_note | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_appointment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| registration_uuid | VARCHAR(36) | 否 | PK |
| schedule_id | INTEGER | 是 | → hoimsystem_doctor_schedule.schedule_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| specialist | INTEGER | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| prefer_time | VARCHAR(5) | 是 |  |
| appointment_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| time | DATE | 是 |  |
| status | INTEGER | 是 |  |
| confirmed | INTEGER | 否 |  |
| confirmed_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| confirmed_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_attendance

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| attendance_id | INTEGER | 否 | PK |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| date | DATE | 是 |  |
| check_in_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| check_out_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_bed

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| bed_id | INTEGER | 否 | PK |
| ward_id | INTEGER | 是 | → hoimsystem_ward.ward_id |
| bed_no | VARCHAR(10) | 是 |  |
| room_no | VARCHAR(10) | 是 |  |
| bed_type | VARCHAR(10) | 是 |  |
| price_per_day | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_blood_cross_match

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| cross_match_id | VARCHAR(36) | 否 | PK |
| request_id | VARCHAR(36) | 否 | → hoimsystem_blood_request.request_id |
| donor_blood_type | VARCHAR(20) | 否 |  |
| result | VARCHAR(100) | 否 |  |
| pass_flag | INTEGER | 否 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| match_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_blood_issue

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| issue_id | VARCHAR(36) | 否 | PK |
| request_id | VARCHAR(36) | 否 | → hoimsystem_blood_request.request_id |
| unit_no | VARCHAR(50) | 否 |  |
| component | VARCHAR(50) | 否 |  |
| volume | INTEGER | 否 |  |
| issuer_id | INTEGER | 否 | → hoimsystem_users.user_id |
| issue_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_blood_request

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| request_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| blood_type | VARCHAR(20) | 否 |  |
| component | VARCHAR(50) | 否 |  |
| volume | INTEGER | 否 |  |
| reason | VARCHAR(300) | 否 |  |
| blood_type_verified | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewer_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_breach_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| breach_id | VARCHAR(36) | 否 | PK |
| registration_id | VARCHAR(36) | 是 | → hoimsystem_registration.registration_uuid |
| breach_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| breach_type | VARCHAR(20) | 是 |  |

## hoimsystem_charge

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| charge_id | VARCHAR(36) | 否 | PK |
| charge_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| prescription_id | VARCHAR(36) | 是 | → hoimsystem_prescription.prescription_id |
| registration_uuid | VARCHAR(36) | 是 |  |
| charge_type | VARCHAR(20) | 是 |  |
| amount | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_charge_item

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| item_id | INTEGER | 否 | PK |
| code | VARCHAR(30) | 否 |  |
| name | VARCHAR(100) | 否 |  |
| category | VARCHAR(30) | 否 |  |
| price | NUMERIC(12, 2) | 否 |  |
| status | INTEGER | 否 |  |
| note | VARCHAR(200) | 是 |  |
| creator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_chronic_disease_registration

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| registration_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| disease_name | VARCHAR(100) | 否 |  |
| card_no | VARCHAR(50) | 是 |  |
| limit_amount | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 否 |  |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_clinical_diagnosis_review

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| review_id | VARCHAR(36) | 否 | PK |
| source_kind | VARCHAR(24) | 否 |  |
| source_id | VARCHAR(36) | 否 |  |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| encounter_ref | VARCHAR(36) | 是 |  |
| diagnosis_text | VARCHAR(300) | 否 |  |
| source_hash | VARCHAR(64) | 否 |  |
| certainty | VARCHAR(24) | 否 |  |
| reason | VARCHAR(1000) | 否 |  |
| revision | INTEGER | 否 |  |
| reviewed_by | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_clinical_pathway

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| pathway_id | INTEGER | 否 | PK |
| name | VARCHAR(100) | 是 |  |
| disease_code | VARCHAR(20) | 是 |  |
| disease_name | VARCHAR(50) | 是 |  |
| steps | VARCHAR(1000) | 是 |  |
| expected_days | INTEGER | 是 |  |
| status | INTEGER | 是 |  |
| source_revision | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_config

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| config_id | INTEGER | 否 | PK |
| config_key | VARCHAR(50) | 是 |  |
| config_value | VARCHAR(200) | 是 |  |
| description | VARCHAR(200) | 是 |  |

## hoimsystem_consumable

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| consumable_id | INTEGER | 否 | PK |
| name | VARCHAR(50) | 是 |  |
| category | VARCHAR(20) | 是 |  |
| stock | INTEGER | 是 |  |
| unit | VARCHAR(10) | 是 |  |
| price | NUMERIC(12, 2) | 是 |  |
| supplier | VARCHAR(50) | 是 |  |
| remark | VARCHAR(200) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_consumable_trace

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| trace_id | VARCHAR(36) | 否 | PK |
| consumable_id | INTEGER | 否 | → hoimsystem_consumable.consumable_id |
| batch_no | VARCHAR(50) | 否 |  |
| serial_no | VARCHAR(80) | 是 |  |
| action | VARCHAR(30) | 否 |  |
| quantity | INTEGER | 否 |  |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| action_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| remark | VARCHAR(300) | 是 |  |

## hoimsystem_critical_care_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| record_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| consciousness | INTEGER | 是 |  |
| gcs_score | INTEGER | 是 |  |
| oxygen_support | VARCHAR(200) | 是 |  |
| blood_pressure | VARCHAR(30) | 是 |  |
| pulse | INTEGER | 是 |  |
| spo2 | FLOAT | 是 |  |
| urine_output | VARCHAR(100) | 是 |  |
| note | VARCHAR(1000) | 是 |  |
| entry_version | VARCHAR(32) | 否 |  |
| time_basis | VARCHAR(24) | 否 |  |

## hoimsystem_cssd_instrument

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| instrument_id | INTEGER | 否 | PK |
| package_name | VARCHAR(100) | 否 |  |
| package_code | VARCHAR(50) | 是 |  |
| contents | VARCHAR(500) | 是 |  |
| sterilize_method | VARCHAR(30) | 是 |  |
| status | INTEGER | 否 |  |
| expire_date | DATE | 是 |  |
| sterilize_date | DATE | 是 |  |
| bd_test | INTEGER | 是 |  |
| biological_monitor | INTEGER | 是 |  |
| current_location | VARCHAR(100) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_daily_operational_metric

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| metric_date | DATE | 否 | PK |
| outpatient_visits | INTEGER | 否 |  |
| emergency_visits | INTEGER | 否 |  |
| admissions | INTEGER | 否 |  |
| discharges | INTEGER | 否 |  |
| active_inpatients | INTEGER | 否 |  |
| prescriptions | INTEGER | 否 |  |
| lab_orders | INTEGER | 否 |  |
| imaging_orders | INTEGER | 否 |  |
| critical_labs | INTEGER | 否 |  |
| successful_payments | INTEGER | 否 |  |
| revenue | NUMERIC(14, 2) | 否 |  |
| refunds | NUMERIC(14, 2) | 否 |  |
| average_queue_wait_minutes | NUMERIC(10, 2) | 是 |  |
| updated_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_department

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| department_id | INTEGER | 否 | PK |
| name | VARCHAR(24) | 是 |  |
| phone | VARCHAR(11) | 是 |  |
| location | VARCHAR(24) | 是 |  |
| director | INTEGER | 是 |  |
| campus_id | INTEGER | 是 | → hoimsystem_hospital_campus.campus_id |

## hoimsystem_department_performance

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| performance_id | INTEGER | 否 | PK |
| period | VARCHAR(10) | 否 |  |
| department_id | INTEGER | 否 | → hoimsystem_department.department_id |
| workload_items | TEXT | 是 |  |
| total_workload | NUMERIC(14, 2) | 是 |  |
| cost_items | TEXT | 是 |  |
| total_cost | NUMERIC(14, 2) | 是 |  |
| coefficient | NUMERIC(6, 3) | 是 |  |
| performance_amount | NUMERIC(14, 2) | 是 |  |
| status | INTEGER | 否 |  |
| creator_id | INTEGER | 是 | → hoimsystem_users.user_id |
| auditor_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| remark | VARCHAR(300) | 是 |  |

## hoimsystem_diagnosis_template

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| template_id | INTEGER | 否 | PK |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| code | VARCHAR(20) | 否 |  |
| name | VARCHAR(100) | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_dict

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| dict_id | INTEGER | 否 | PK |
| dict_type | VARCHAR(20) | 是 |  |
| dict_code | VARCHAR(20) | 是 |  |
| dict_value | VARCHAR(50) | 是 |  |
| sort_order | INTEGER | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_digital_signature_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| signature_id | VARCHAR(36) | 否 | PK |
| signer_id | INTEGER | 否 | → hoimsystem_users.user_id |
| doc_type | VARCHAR(30) | 否 |  |
| reference_id | VARCHAR(60) | 是 |  |
| content_hash | VARCHAR(64) | 否 |  |
| sign_hash | VARCHAR(64) | 否 |  |
| sign_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_discharge_summary

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| summary_id | INTEGER | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| discharge_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| hospital_days | INTEGER | 是 |  |
| admission_diagnosis | VARCHAR(200) | 是 |  |
| discharge_diagnosis | VARCHAR(200) | 是 |  |
| treatment_summary | VARCHAR(1000) | 是 |  |
| discharge_status | INTEGER | 是 |  |
| discharge_instruction | VARCHAR(500) | 是 |  |
| follow_up_plan | VARCHAR(200) | 是 |  |
| note | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_disinfection_monitor

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| monitor_id | INTEGER | 否 | PK |
| area | VARCHAR(100) | 否 |  |
| item | VARCHAR(100) | 否 |  |
| result | VARCHAR(100) | 否 |  |
| standard | VARCHAR(100) | 是 |  |
| pass_flag | INTEGER | 否 |  |
| remark | VARCHAR(300) | 是 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| monitor_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_dispense_verification

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| verification_id | VARCHAR(36) | 否 | PK |
| prescription_id | VARCHAR(36) | 否 | → hoimsystem_prescription.prescription_id |
| pharmacist_id | INTEGER | 否 | → hoimsystem_users.user_id |
| verifier_id | INTEGER | 是 | → hoimsystem_users.user_id |
| status | INTEGER | 否 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| verify_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_doctor

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| doctor_id | INTEGER | 否 | PK |
| name | VARCHAR(24) | 是 |  |
| sex | INTEGER | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| title | VARCHAR(10) | 是 |  |
| education | VARCHAR(10) | 是 |  |
| phone | VARCHAR(11) | 是 |  |
| permission | VARCHAR(10) | 是 |  |
| user_id | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_doctor_schedule

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| schedule_id | INTEGER | 否 | PK |
| week | VARCHAR(5) | 是 |  |
| time | VARCHAR(2) | 是 |  |
| number | INTEGER | 是 |  |
| specialist | INTEGER | 是 |  |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |

## hoimsystem_drg_grouping

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| grouping_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| home_id | VARCHAR(36) | 是 | → hoimsystem_medical_record_home.home_id |
| rule_id | INTEGER | 是 | → hoimsystem_drg_rule.rule_id |
| group_code | VARCHAR(30) | 否 |  |
| payment_method | VARCHAR(10) | 否 |  |
| diagnosis | VARCHAR(300) | 否 |  |
| diagnosis_codes | VARCHAR(500) | 是 |  |
| procedure_codes | VARCHAR(500) | 是 |  |
| grouping_method | VARCHAR(20) | 否 |  |
| expected_amount | NUMERIC(12, 2) | 否 |  |
| actual_amount | NUMERIC(12, 2) | 否 |  |
| profit | NUMERIC(12, 2) | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_drg_rule

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| rule_id | INTEGER | 否 | PK |
| payment_method | VARCHAR(10) | 否 |  |
| group_code | VARCHAR(30) | 否 |  |
| group_name | VARCHAR(200) | 否 |  |
| diagnosis_prefix | VARCHAR(20) | 否 |  |
| procedure_prefix | VARCHAR(20) | 否 |  |
| expected_amount | NUMERIC(12, 2) | 否 |  |
| priority | INTEGER | 否 |  |
| version | VARCHAR(30) | 否 |  |
| effective_from | DATE | 是 |  |
| effective_to | DATE | 是 |  |
| status | INTEGER | 否 |  |
| creator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_drug_damage

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| damage_id | VARCHAR(36) | 否 | PK |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| quantity | INTEGER | 否 |  |
| damage_type | VARCHAR(20) | 否 |  |
| batch_no | VARCHAR(60) | 是 |  |
| reason | VARCHAR(300) | 否 |  |
| status | INTEGER | 否 |  |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| approver_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| approve_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_emergency_green_channel

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| channel_id | VARCHAR(36) | 否 | PK |
| triage_id | VARCHAR(36) | 否 | → hoimsystem_emergency_triage.triage_id |
| reason | VARCHAR(500) | 否 |  |
| status | INTEGER | 否 |  |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| approver_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| action_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| note | VARCHAR(500) | 是 |  |

## hoimsystem_emergency_medical_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | VARCHAR(36) | 否 | PK |
| triage_id | VARCHAR(36) | 否 | → hoimsystem_emergency_triage.triage_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| chief_complaint | VARCHAR(500) | 否 |  |
| present_illness | VARCHAR(1000) | 是 |  |
| physical_exam | VARCHAR(1000) | 是 |  |
| diagnosis | VARCHAR(500) | 是 |  |
| treatment_plan | VARCHAR(1000) | 是 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| sign_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_emergency_observation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| observation_id | VARCHAR(36) | 否 | PK |
| triage_id | VARCHAR(36) | 否 | → hoimsystem_emergency_triage.triage_id |
| start_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| end_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| condition | VARCHAR(500) | 否 |  |
| medical_advice | VARCHAR(500) | 是 |  |
| fee_amount | NUMERIC(12, 2) | 否 |  |
| fee_status | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_emergency_rescue_event

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| event_id | VARCHAR(36) | 否 | PK |
| triage_id | VARCHAR(36) | 否 | → hoimsystem_emergency_triage.triage_id |
| event_type | VARCHAR(30) | 否 |  |
| description | VARCHAR(500) | 否 |  |
| medication | VARCHAR(300) | 是 |  |
| event_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_emergency_triage

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| triage_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| triage_level | INTEGER | 否 |  |
| chief_complaint | VARCHAR(500) | 否 |  |
| vital_signs | VARCHAR(500) | 是 |  |
| green_channel | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_equipment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| equipment_id | INTEGER | 否 | PK |
| asset_no | VARCHAR(40) | 否 |  |
| name | VARCHAR(100) | 否 |  |
| category | VARCHAR(50) | 是 |  |
| model | VARCHAR(100) | 是 |  |
| manufacturer | VARCHAR(100) | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| location | VARCHAR(100) | 是 |  |
| purchase_date | DATE | 是 |  |
| expiry_date | DATE | 是 |  |
| status | INTEGER | 否 |  |
| responsible_id | INTEGER | 是 | → hoimsystem_users.user_id |
| last_inventory_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| inventory_status | INTEGER | 否 |  |
| inventory_note | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_equipment_inspection

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| inspection_id | INTEGER | 否 | PK |
| equipment_id | INTEGER | 否 | → hoimsystem_equipment.equipment_id |
| result | VARCHAR(300) | 否 |  |
| pass_flag | INTEGER | 否 |  |
| inspector_id | INTEGER | 否 | → hoimsystem_users.user_id |
| inspection_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| next_date | DATE | 是 |  |

## hoimsystem_equipment_maintenance

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| maintenance_id | VARCHAR(36) | 否 | PK |
| equipment_id | INTEGER | 否 | → hoimsystem_equipment.equipment_id |
| maintenance_type | VARCHAR(50) | 否 |  |
| description | VARCHAR(500) | 否 |  |
| cost | NUMERIC(12, 2) | 否 |  |
| status | INTEGER | 否 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| complete_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_exam_appointment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| appointment_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| package_id | INTEGER | 是 | → hoimsystem_exam_package.package_id |
| exam_date | DATE | 是 |  |
| status | INTEGER | 是 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_exam_item

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| item_id | INTEGER | 否 | PK |
| name | VARCHAR(50) | 是 |  |
| category | VARCHAR(20) | 是 |  |
| unit | VARCHAR(10) | 是 |  |
| reference_range | VARCHAR(50) | 是 |  |
| price | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_exam_package

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| package_id | INTEGER | 否 | PK |
| name | VARCHAR(50) | 是 |  |
| category | VARCHAR(20) | 是 |  |
| price | NUMERIC(12, 2) | 是 |  |
| items | VARCHAR(500) | 是 |  |
| description | VARCHAR(200) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_exam_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | VARCHAR(36) | 否 | PK |
| appointment_id | VARCHAR(36) | 是 | → hoimsystem_exam_appointment.appointment_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| package_id | INTEGER | 是 | → hoimsystem_exam_package.package_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| overall_result | VARCHAR(20) | 是 |  |
| overall_advice | VARCHAR(500) | 是 |  |
| exam_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_exam_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| result_id | INTEGER | 否 | PK |
| record_id | VARCHAR(36) | 是 | → hoimsystem_exam_record.record_id |
| item_id | INTEGER | 是 | → hoimsystem_exam_item.item_id |
| item_name | VARCHAR(50) | 是 |  |
| result_value | VARCHAR(100) | 是 |  |
| unit | VARCHAR(10) | 是 |  |
| reference_range | VARCHAR(50) | 是 |  |
| abnormal_flag | INTEGER | 是 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_family_member

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| family_member_id | INTEGER | 否 | PK |
| owner_patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| member_patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| relation | VARCHAR(20) | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_follow_up

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| follow_up_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| plan_date | DATE | 是 |  |
| content | VARCHAR(200) | 是 |  |
| status | INTEGER | 是 |  |
| result | VARCHAR(200) | 是 |  |
| patient_feedback | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_guide_faq

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| faq_id | INTEGER | 否 | PK |
| question | VARCHAR(200) | 否 |  |
| answer | TEXT | 否 |  |
| category | VARCHAR(50) | 是 |  |
| sort_order | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_hand_hygiene_observation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| observation_id | INTEGER | 否 | PK |
| observe_date | DATE | 否 |  |
| department | VARCHAR(100) | 否 |  |
| moment | VARCHAR(50) | 是 |  |
| opportunities | INTEGER | 否 |  |
| actions | INTEGER | 否 |  |
| observer_id | INTEGER | 是 | → hoimsystem_users.user_id |
| remark | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_home_icd_binding

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| binding_id | INTEGER | 否 | PK |
| home_id | VARCHAR(36) | 否 | → hoimsystem_medical_record_home.home_id |
| kind | VARCHAR(10) | 否 |  |
| icd_code | VARCHAR(20) | 否 |  |
| icd_name | VARCHAR(200) | 否 |  |
| is_primary | INTEGER | 否 |  |
| coder_id | INTEGER | 否 | → hoimsystem_users.user_id |
| code_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| remark | VARCHAR(300) | 是 |  |

## hoimsystem_hospital_campus

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| campus_id | INTEGER | 否 | PK |
| code | VARCHAR(30) | 否 |  |
| name | VARCHAR(50) | 否 |  |
| address | VARCHAR(200) | 否 |  |
| phone | VARCHAR(20) | 否 |  |
| status | INTEGER | 否 |  |
| sort_order | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_hqms_indicator

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| indicator_id | INTEGER | 否 | PK |
| period | VARCHAR(10) | 否 |  |
| indicator_code | VARCHAR(50) | 否 |  |
| indicator_name | VARCHAR(200) | 否 |  |
| indicator_value | NUMERIC(14, 4) | 是 |  |
| numerator | NUMERIC(14, 4) | 是 |  |
| denominator | NUMERIC(14, 4) | 是 |  |
| unit | VARCHAR(20) | 是 |  |
| department | VARCHAR(100) | 是 |  |
| report_status | INTEGER | 否 |  |
| reporter_id | INTEGER | 是 | → hoimsystem_users.user_id |
| remark | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_icd10_diagnosis

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| diagnosis_id | INTEGER | 否 | PK |
| code | VARCHAR(20) | 否 |  |
| name | VARCHAR(200) | 否 |  |
| category | VARCHAR(100) | 是 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_icd10_operation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| operation_id | INTEGER | 否 | PK |
| code | VARCHAR(20) | 否 |  |
| name | VARCHAR(200) | 否 |  |
| category | VARCHAR(100) | 是 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_icu_score

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| score_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 是 |  |
| score_type | VARCHAR(20) | 否 |  |
| scene | VARCHAR(10) | 是 |  |
| total_score | INTEGER | 否 |  |
| detail_json | TEXT | 是 |  |
| interpretation | VARCHAR(200) | 是 |  |
| assessor_id | INTEGER | 是 | → hoimsystem_users.user_id |
| assess_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| calculation_version | VARCHAR(40) | 否 |  |
| assessed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_imaging_film

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| film_id | VARCHAR(36) | 否 | PK |
| imaging_order_id | VARCHAR(36) | 否 | → hoimsystem_imaging_order.imaging_order_id |
| delivery_type | VARCHAR(10) | 否 |  |
| copies | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| cloud_url | VARCHAR(500) | 是 |  |
| requester_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| complete_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_imaging_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| imaging_order_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| modality | VARCHAR(30) | 否 |  |
| body_part | VARCHAR(100) | 否 |  |
| clinical_diagnosis | VARCHAR(300) | 是 |  |
| priority | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| accession_no | VARCHAR(40) | 是 |  |
| viewer_url | VARCHAR(500) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| schedule_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| external_order_id | VARCHAR(100) | 是 |  |
| integration_status | VARCHAR(20) | 否 |  |
| last_sync_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_imaging_report

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| report_id | VARCHAR(36) | 否 | PK |
| imaging_order_id | VARCHAR(36) | 否 | → hoimsystem_imaging_order.imaging_order_id |
| template_id | INTEGER | 是 | → hoimsystem_imaging_template.template_id |
| findings | TEXT | 否 |  |
| impression | TEXT | 否 |  |
| author_id | INTEGER | 否 | → hoimsystem_users.user_id |
| reviewer_id | INTEGER | 是 | → hoimsystem_users.user_id |
| status | INTEGER | 否 |  |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_note | VARCHAR(300) | 是 |  |

## hoimsystem_imaging_template

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| template_id | INTEGER | 否 | PK |
| name | VARCHAR(100) | 否 |  |
| modality | VARCHAR(30) | 否 |  |
| content | TEXT | 否 |  |
| creator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_infection_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| case_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| infection_type | VARCHAR(100) | 否 |  |
| pathogen | VARCHAR(100) | 是 |  |
| onset_date | DATE | 否 |  |
| severity | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| description | VARCHAR(500) | 是 |  |
| reporter_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_infusion_observation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| observation_id | INTEGER | 否 | PK |
| infusion_id | VARCHAR(36) | 否 | → hoimsystem_infusion_order.infusion_id |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| drip_rate | INTEGER | 否 |  |
| volume | INTEGER | 是 |  |
| condition | VARCHAR(200) | 否 |  |
| observe_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_infusion_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| infusion_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| dose | VARCHAR(50) | 否 |  |
| batch_no | VARCHAR(50) | 否 |  |
| drip_rate | INTEGER | 是 |  |
| status | INTEGER | 否 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| start_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| end_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_injection_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| injection_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| route | VARCHAR(10) | 否 |  |
| dose | VARCHAR(50) | 否 |  |
| status | INTEGER | 否 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| execute_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| complete_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_inpatient_arterial_pair_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| support_source_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| event_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| reference_snapshot_json | TEXT | 否 |  |
| author_qualification_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_charge

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| charge_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| item_name | VARCHAR(50) | 是 |  |
| item_type | VARCHAR(10) | 是 |  |
| quantity | FLOAT | 是 |  |
| unit_price | NUMERIC(12, 2) | 是 |  |
| total_amount | NUMERIC(12, 2) | 是 |  |
| charge_date | DATE | 是 |  |
| related_order_id | VARCHAR(36) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| settled_by | INTEGER | 是 | → hoimsystem_users.user_id |
| settled_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| refunded_by | INTEGER | 是 | → hoimsystem_users.user_id |
| refunded_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| refund_reason | VARCHAR(200) | 是 |  |

## hoimsystem_inpatient_gcs_observation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| gcs_observation_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| observed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| anchor_point_id | VARCHAR(36) | 是 | → hoimsystem_inpatient_observation.observation_id |
| payload_json | TEXT | 否 |  |
| anchor_snapshot_json | TEXT | 是 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_infection_episode_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| support_source_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| event_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| reference_snapshot_json | TEXT | 否 |  |
| author_qualification_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_lab_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| lab_source_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| observation_id | VARCHAR(36) | 否 | → hoimsystem_lab_observation.observation_id |
| active_observation_id | VARCHAR(36) | 是 |  |
| mapping_id | VARCHAR(36) | 否 | → hoimsystem_ai_lab_mapping.mapping_id |
| collected_at_utc | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| registered_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| available_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| raw_original_hash | VARCHAR(64) | 否 |  |
| mapping_content_hash | VARCHAR(64) | 否 |  |
| snapshot_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_map_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| support_source_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| event_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| reference_snapshot_json | TEXT | 否 |  |
| author_qualification_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_observation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| observation_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| observed_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| order_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| order_type | INTEGER | 是 |  |
| category | VARCHAR(10) | 是 |  |
| start_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| stop_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |
| priority | INTEGER | 是 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_inpatient_order_item

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| item_id | VARCHAR(36) | 否 | PK |
| order_id | VARCHAR(36) | 是 | → hoimsystem_inpatient_order.order_id |
| item_name | VARCHAR(50) | 是 |  |
| item_type | VARCHAR(10) | 是 |  |
| item_id_ref | INTEGER | 是 |  |
| dose | VARCHAR(20) | 是 |  |
| unit | VARCHAR(10) | 是 |  |
| frequency | VARCHAR(20) | 是 |  |
| route | VARCHAR(20) | 是 |  |
| days | INTEGER | 是 |  |
| quantity | INTEGER | 是 |  |
| unit_price | NUMERIC(12, 2) | 是 |  |
| total_price | NUMERIC(12, 2) | 是 |  |
| note | VARCHAR(100) | 是 |  |

## hoimsystem_inpatient_respiratory_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| support_source_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| event_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| reference_snapshot_json | TEXT | 否 |  |
| author_qualification_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_urine_interval

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| interval_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| start_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| end_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(40) | 否 |  |
| payload_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_inpatient_vasoactive_source

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| support_source_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| event_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| recorded_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| created_by | INTEGER | 否 | → hoimsystem_users.user_id |
| schema_version | VARCHAR(48) | 否 |  |
| payload_json | TEXT | 否 |  |
| reference_snapshot_json | TEXT | 否 |  |
| author_qualification_json | TEXT | 否 |  |
| content_hash | VARCHAR(64) | 否 |  |
| status | VARCHAR(16) | 否 |  |
| revision | INTEGER | 否 |  |
| revoked_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| revoked_by | INTEGER | 是 | → hoimsystem_users.user_id |
| revoke_reason | VARCHAR(1000) | 否 |  |

## hoimsystem_insurance_catalog

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| catalog_id | INTEGER | 否 | PK |
| code | VARCHAR(40) | 否 |  |
| name | VARCHAR(100) | 否 |  |
| category | VARCHAR(50) | 是 |  |
| reimbursement_ratio | NUMERIC(5, 4) | 否 |  |
| status | INTEGER | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_insurance_catalog_mapping

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| mapping_id | INTEGER | 否 | PK |
| local_item_type | VARCHAR(20) | 否 |  |
| local_item_id | INTEGER | 是 |  |
| local_item_name | VARCHAR(200) | 否 |  |
| insurance_code | VARCHAR(50) | 否 |  |
| insurance_name | VARCHAR(200) | 否 |  |
| insurance_category | VARCHAR(30) | 是 |  |
| self_pay_ratio | NUMERIC(5, 2) | 是 |  |
| unit_price_limit | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_insurance_settlement

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| settlement_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| insurance_no | VARCHAR(50) | 否 |  |
| total_amount | NUMERIC(12, 2) | 否 |  |
| covered_amount | NUMERIC(12, 2) | 否 |  |
| self_amount | NUMERIC(12, 2) | 否 |  |
| status | INTEGER | 否 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| settlement_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| external_settlement_id | VARCHAR(100) | 是 |  |
| integration_status | VARCHAR(20) | 否 |  |
| last_sync_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_integration_outbox

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| event_id | VARCHAR(36) | 否 | PK |
| destination | VARCHAR(30) | 否 |  |
| event_type | VARCHAR(80) | 否 |  |
| aggregate_type | VARCHAR(50) | 否 |  |
| aggregate_id | VARCHAR(100) | 否 |  |
| payload_json | TEXT | 否 |  |
| status | VARCHAR(16) | 否 |  |
| attempts | INTEGER | 否 |  |
| next_attempt_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| last_attempt_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| delivered_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| last_http_status | INTEGER | 是 |  |
| last_error | VARCHAR(1000) | 是 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_inventory_adjustment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| adjustment_id | INTEGER | 否 | PK |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| adjustment_type | VARCHAR(10) | 否 |  |
| quantity | INTEGER | 否 |  |
| reason | VARCHAR(200) | 否 |  |
| status | INTEGER | 否 |  |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| approver_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| approve_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_invoice

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| invoice_id | VARCHAR(36) | 否 | PK |
| charge_id | VARCHAR(36) | 是 | → hoimsystem_charge.charge_id |
| invoice_no | VARCHAR(24) | 是 |  |
| amount | NUMERIC(12, 2) | 是 |  |
| tax | NUMERIC(12, 2) | 是 |  |
| invoice_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_lab_observation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| observation_id | VARCHAR(36) | 否 | PK |
| lab_result_id | VARCHAR(36) | 否 | → hoimsystem_lab_result.lab_result_id |
| code | VARCHAR(80) | 否 |  |
| code_system | VARCHAR(80) | 否 |  |
| display | VARCHAR(120) | 否 |  |
| value_num | NUMERIC(24, 8) | 是 |  |
| value_text | VARCHAR(500) | 是 |  |
| unit | VARCHAR(40) | 是 |  |
| reference_low | NUMERIC(24, 8) | 是 |  |
| reference_high | NUMERIC(24, 8) | 是 |  |
| reference_text | VARCHAR(200) | 是 |  |
| collected_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| method | VARCHAR(100) | 否 |  |
| specimen_type | VARCHAR(80) | 否 |  |
| flag | VARCHAR(16) | 否 |  |

## hoimsystem_lab_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| lab_order_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| check_type | VARCHAR(20) | 是 |  |
| check_items | VARCHAR(200) | 是 |  |
| urgent | INTEGER | 是 |  |
| status | INTEGER | 是 |  |
| sample_status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| external_order_id | VARCHAR(100) | 是 |  |
| integration_status | VARCHAR(20) | 否 |  |
| last_sync_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_lab_package

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| package_id | INTEGER | 否 | PK |
| code | VARCHAR(30) | 否 |  |
| name | VARCHAR(100) | 否 |  |
| category | VARCHAR(50) | 是 |  |
| items | VARCHAR(1000) | 否 |  |
| price | NUMERIC(12, 2) | 否 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_lab_qc_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| qc_id | VARCHAR(36) | 否 | PK |
| qc_name | VARCHAR(100) | 否 |  |
| level | VARCHAR(30) | 否 |  |
| target_value | FLOAT | 否 |  |
| measured_value | FLOAT | 否 |  |
| unit | VARCHAR(20) | 是 |  |
| pass_flag | INTEGER | 否 |  |
| remark | VARCHAR(300) | 是 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| qc_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_lab_result

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| lab_result_id | VARCHAR(36) | 否 | PK |
| lab_order_id | VARCHAR(36) | 是 | → hoimsystem_lab_order.lab_order_id |
| sample_id | VARCHAR(20) | 是 |  |
| result | TEXT | 是 |  |
| abnormal_flag | INTEGER | 是 |  |
| technician_id | INTEGER | 是 | → hoimsystem_users.user_id |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| audit_status | INTEGER | 是 |  |
| critical_status | INTEGER | 否 |  |
| critical_notified_by | INTEGER | 是 | → hoimsystem_users.user_id |
| critical_notified_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| auditor_id | INTEGER | 是 | → hoimsystem_users.user_id |
| audit_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| critical_acknowledged_by | INTEGER | 是 | → hoimsystem_users.user_id |
| critical_acknowledged_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| critical_handled_by | INTEGER | 是 | → hoimsystem_users.user_id |
| critical_handled_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| critical_handling_note | VARCHAR(500) | 是 |  |

## hoimsystem_login_lockouts

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| lock_key | VARCHAR(120) | 否 | PK |
| fail_count | INTEGER | 否 |  |
| locked_until | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_mdro_isolation

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| mdro_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| pathogen | VARCHAR(100) | 否 |  |
| specimen | VARCHAR(50) | 是 |  |
| isolation_type | VARCHAR(30) | 否 |  |
| start_date | DATE | 否 |  |
| end_date | DATE | 是 |  |
| bed_label | INTEGER | 是 |  |
| status | INTEGER | 否 |  |
| remark | VARCHAR(300) | 是 |  |
| reporter_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_mdt_case

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| mdt_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| diagnosis | VARCHAR(200) | 是 |  |
| department_ids | VARCHAR(100) | 是 |  |
| status | INTEGER | 是 |  |
| result | VARCHAR(500) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| applicant_id | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewer_id | INTEGER | 是 | → hoimsystem_users.user_id |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_note | VARCHAR(200) | 是 |  |

## hoimsystem_medical_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| medical_record_id | VARCHAR(36) | 否 | PK |
| consultation_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| symptom | VARCHAR(100) | 是 |  |
| result | VARCHAR(100) | 是 |  |
| registration_uuid | VARCHAR(36) | 是 | → hoimsystem_registration.registration_uuid |
| status | INTEGER | 否 |  |
| sign_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_medical_record_archive

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| archive_id | VARCHAR(36) | 否 | PK |
| home_id | VARCHAR(36) | 否 | → hoimsystem_medical_record_home.home_id |
| archive_no | VARCHAR(40) | 否 |  |
| location | VARCHAR(100) | 是 |  |
| status | INTEGER | 否 |  |
| borrower_id | INTEGER | 是 | → hoimsystem_users.user_id |
| borrow_reason | VARCHAR(300) | 是 |  |
| borrow_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| return_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| borrow_status | INTEGER | 否 |  |
| approver_id | INTEGER | 是 | → hoimsystem_users.user_id |
| approve_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| reject_reason | VARCHAR(300) | 是 |  |
| archived_by | INTEGER | 是 | → hoimsystem_users.user_id |
| archive_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| seal_reason | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_medical_record_home

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| home_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| admission_diagnosis | VARCHAR(500) | 否 |  |
| discharge_diagnosis | VARCHAR(500) | 是 |  |
| other_diagnosis | VARCHAR(1000) | 是 |  |
| operation_summary | VARCHAR(1000) | 是 |  |
| complication | VARCHAR(1000) | 是 |  |
| discharge_status | INTEGER | 否 |  |
| total_fee | NUMERIC(12, 2) | 否 |  |
| status | INTEGER | 否 |  |
| creator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| submit_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_medical_record_home_quality

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| quality_id | VARCHAR(36) | 否 | PK |
| home_id | VARCHAR(36) | 否 | → hoimsystem_medical_record_home.home_id |
| check_item | VARCHAR(100) | 否 |  |
| check_result | INTEGER | 否 |  |
| issue | VARCHAR(500) | 是 |  |
| score | INTEGER | 否 |  |
| checker_id | INTEGER | 否 | → hoimsystem_users.user_id |
| check_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_medical_record_quality

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| quality_id | INTEGER | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| record_id | VARCHAR(36) | 是 | → hoimsystem_structured_medical_record.record_id |
| check_item | VARCHAR(50) | 是 |  |
| check_result | INTEGER | 是 |  |
| issue | VARCHAR(200) | 是 |  |
| score | INTEGER | 是 |  |
| checker_id | INTEGER | 是 | → hoimsystem_users.user_id |
| check_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_medical_record_template

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| template_id | INTEGER | 否 | PK |
| name | VARCHAR(50) | 是 |  |
| category | VARCHAR(20) | 是 |  |
| content | TEXT | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| is_default | INTEGER | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_medication_administration

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| administration_id | VARCHAR(36) | 否 | PK |
| execution_id | INTEGER | 否 | → hoimsystem_order_execution.execution_id |
| order_id | VARCHAR(36) | 否 | → hoimsystem_inpatient_order.order_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| patient_barcode | VARCHAR(64) | 否 |  |
| medication_barcodes_json | TEXT | 否 |  |
| status | INTEGER | 否 |  |
| verified_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| administration_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| note | VARCHAR(300) | 是 |  |

## hoimsystem_message

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| message_id | INTEGER | 否 | PK |
| recipient_id | INTEGER | 是 | → hoimsystem_users.user_id |
| title | VARCHAR(100) | 是 |  |
| content | VARCHAR(500) | 是 |  |
| msg_type | VARCHAR(20) | 是 |  |
| is_read | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_navigation_edge

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| edge_id | INTEGER | 否 | PK |
| from_node_id | INTEGER | 否 | → hoimsystem_navigation_node.node_id |
| to_node_id | INTEGER | 否 | → hoimsystem_navigation_node.node_id |
| distance | FLOAT | 否 |  |
| instruction | VARCHAR(200) | 否 |  |
| bidirectional | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_navigation_node

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| node_id | INTEGER | 否 | PK |
| code | VARCHAR(40) | 否 |  |
| name | VARCHAR(80) | 否 |  |
| node_type | VARCHAR(20) | 否 |  |
| floor | VARCHAR(20) | 否 |  |
| location | VARCHAR(200) | 否 |  |
| campus_id | INTEGER | 是 | → hoimsystem_hospital_campus.campus_id |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_notice

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| notice_id | VARCHAR(36) | 否 | PK |
| title | VARCHAR(12) | 是 |  |
| content | TEXT | 是 |  |
| isemergency | INTEGER | 是 |  |
| towho | VARCHAR(100) | 是 |  |
| sendtime | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| expiredtime | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| readnum | INTEGER | 是 |  |
| writer_id | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_notifiable_disease_report

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| report_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| disease_name | VARCHAR(100) | 否 |  |
| disease_class | VARCHAR(10) | 是 |  |
| onset_date | DATE | 是 |  |
| diagnosis_date | DATE | 否 |  |
| death_date | DATE | 是 |  |
| case_classification | VARCHAR(30) | 是 |  |
| report_status | INTEGER | 否 |  |
| report_card_no | VARCHAR(30) | 是 |  |
| reporter_id | INTEGER | 是 | → hoimsystem_users.user_id |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| audit_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| auditor_id | INTEGER | 是 | → hoimsystem_users.user_id |
| remark | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_nursing_assessment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| assessment_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| adl_score | INTEGER | 是 |  |
| pressure_ulcer_risk | INTEGER | 是 |  |
| fall_risk | INTEGER | 是 |  |
| consciousness | INTEGER | 是 |  |
| nutrition_risk | INTEGER | 是 |  |
| entry_version | VARCHAR(32) | 否 |  |
| assessed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| note | VARCHAR(1000) | 是 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_nursing_plan

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| plan_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 否 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| nursing_diagnosis | VARCHAR(500) | 否 |  |
| goal | VARCHAR(500) | 否 |  |
| measures | VARCHAR(1000) | 否 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_nursing_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | INTEGER | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| record_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| consciousness | VARCHAR(10) | 是 |  |
| temperature | FLOAT | 是 |  |
| pulse | INTEGER | 是 |  |
| respiration | INTEGER | 是 |  |
| blood_pressure | VARCHAR(20) | 是 |  |
| spo2 | FLOAT | 是 |  |
| intake | VARCHAR(50) | 是 |  |
| output | VARCHAR(50) | 是 |  |
| skin_condition | VARCHAR(50) | 是 |  |
| drainage | VARCHAR(50) | 是 |  |
| note | VARCHAR(500) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_occupational_exposure

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| exposure_id | VARCHAR(36) | 否 | PK |
| exposure_type | VARCHAR(100) | 否 |  |
| source_patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| body_site | VARCHAR(100) | 否 |  |
| description | VARCHAR(500) | 否 |  |
| action_taken | VARCHAR(500) | 是 |  |
| status | INTEGER | 否 |  |
| reporter_id | INTEGER | 否 | → hoimsystem_users.user_id |
| exposure_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_operation_log

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| log_id | INTEGER | 否 | PK |
| user_id | INTEGER | 是 | → hoimsystem_users.user_id |
| username | VARCHAR(50) | 是 |  |
| role | VARCHAR(20) | 是 |  |
| action | VARCHAR(50) | 是 |  |
| target | VARCHAR(100) | 是 |  |
| detail | VARCHAR(500) | 是 |  |
| result | VARCHAR(20) | 是 |  |
| status_code | INTEGER | 是 |  |
| response_time_ms | FLOAT | 是 |  |
| ip | VARCHAR(40) | 是 |  |
| method | VARCHAR(10) | 是 |  |
| path | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_order_execution

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| execution_id | INTEGER | 否 | PK |
| order_id | VARCHAR(36) | 是 | → hoimsystem_inpatient_order.order_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| planned_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| execution_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |
| note | VARCHAR(200) | 是 |  |

## hoimsystem_pathway_enrollment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| enrollment_id | INTEGER | 否 | PK |
| pathway_id | INTEGER | 否 | → hoimsystem_clinical_pathway.pathway_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| admission_id | VARCHAR(36) | 是 |  |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| status | INTEGER | 否 |  |
| enroll_date | DATE | 否 |  |
| exit_date | DATE | 是 |  |
| variation_reason | VARCHAR(300) | 是 |  |
| variation_type | VARCHAR(20) | 是 |  |
| exit_reason | VARCHAR(300) | 是 |  |
| completed_items | INTEGER | 是 |  |
| total_items | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_patient

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| patient_id | INTEGER | 否 | PK |
| name | VARCHAR(24) | 是 |  |
| sex | INTEGER | 是 |  |
| identity | VARCHAR(20) | 是 |  |
| birthday | DATE | 是 |  |
| phone | VARCHAR(11) | 是 |  |
| address | VARCHAR(100) | 是 |  |
| permission | VARCHAR(10) | 是 |  |
| allergy_history | VARCHAR(200) | 是 |  |
| prepaid_balance | NUMERIC(12, 2) | 是 |  |

## hoimsystem_patient_allergy

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| allergy_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| allergen | VARCHAR(100) | 否 |  |
| reaction | VARCHAR(200) | 否 |  |
| severity | INTEGER | 否 |  |
| note | VARCHAR(200) | 是 |  |
| status | INTEGER | 否 |  |
| reporter_id | INTEGER | 否 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_patient_card

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| card_id | VARCHAR(36) | 否 | PK |
| card_no | VARCHAR(24) | 否 |  |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| status | INTEGER | 否 |  |
| issue_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| lost_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| cancel_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| issuer_id | INTEGER | 否 | → hoimsystem_users.user_id |

## hoimsystem_patient_clinical_profile

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| patient_id | INTEGER | 否 | PK, → hoimsystem_patient.patient_id |
| pregnant | INTEGER | 是 |  |
| egfr | NUMERIC(8, 2) | 是 |  |
| hepatic_impairment | INTEGER | 否 |  |
| diagnoses_json | TEXT | 否 |  |
| labs_json | TEXT | 否 |  |
| updated_by | INTEGER | 否 | → hoimsystem_users.user_id |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_patrol_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| patrol_id | INTEGER | 否 | PK |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| content | VARCHAR(500) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_payment

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| payment_id | INTEGER | 否 | PK |
| payment_no | VARCHAR(32) | 是 |  |
| charge_id | VARCHAR(36) | 是 | → hoimsystem_charge.charge_id |
| channel | VARCHAR(10) | 是 |  |
| amount | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 是 |  |
| qr_code_data | VARCHAR(200) | 是 |  |
| paid_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| refunded_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| external_payment_id | VARCHAR(100) | 是 |  |
| integration_status | VARCHAR(20) | 否 |  |
| failure_reason | VARCHAR(200) | 是 |  |
| last_sync_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_perioperative_antibiotic

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| perioperative_id | VARCHAR(36) | 否 | PK |
| application_id | VARCHAR(36) | 否 | → hoimsystem_surgery_application.application_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| prescriber_id | INTEGER | 否 | → hoimsystem_users.user_id |
| dose | VARCHAR(100) | 否 |  |
| timing_minutes | INTEGER | 否 |  |
| indication | VARCHAR(300) | 是 |  |
| status | INTEGER | 否 |  |
| administered_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_pharmaceutical

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| pharmaceutical_id | INTEGER | 否 | PK |
| name | VARCHAR(24) | 是 |  |
| stock | INTEGER | 是 |  |
| price | NUMERIC(12, 2) | 是 |  |
| expireddate | DATE | 是 |  |
| purchasing_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| supplier | VARCHAR(24) | 是 |  |
| remark | VARCHAR(100) | 是 |  |
| status | INTEGER | 是 |  |
| antibiotic_level | INTEGER | 是 |  |
| barcode | VARCHAR(64) | 是 |  |

## hoimsystem_pharmaceutical_batch

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| batch_id | INTEGER | 否 | PK |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| batch_no | VARCHAR(60) | 否 |  |
| expiry_date | DATE | 是 |  |
| stock | INTEGER | 否 |  |
| location | VARCHAR(100) | 否 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_pharmaceutical_stock_ledger

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| ledger_id | INTEGER | 否 | PK |
| batch_id | INTEGER | 否 | → hoimsystem_pharmaceutical_batch.batch_id |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| transaction_type | VARCHAR(20) | 否 |  |
| quantity | INTEGER | 否 |  |
| before_stock | INTEGER | 否 |  |
| after_stock | INTEGER | 否 |  |
| reference_type | VARCHAR(30) | 是 |  |
| reference_id | VARCHAR(60) | 是 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| reason | VARCHAR(200) | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_pivas_batch

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| batch_id | INTEGER | 否 | PK |
| batch_no | VARCHAR(30) | 否 |  |
| plan_date | DATE | 否 |  |
| ward_id | INTEGER | 是 | → hoimsystem_ward.ward_id |
| status | INTEGER | 否 |  |
| label_count | INTEGER | 是 |  |
| cytotoxic | INTEGER | 是 |  |
| tpn | INTEGER | 是 |  |
| dispenser_id | INTEGER | 是 | → hoimsystem_users.user_id |
| checker_id | INTEGER | 是 | → hoimsystem_users.user_id |
| courier_id | INTEGER | 是 | → hoimsystem_users.user_id |
| receive_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| remark | VARCHAR(300) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_pre_pha

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| pre_pha_id | VARCHAR(36) | 否 | PK |
| prescription_id | VARCHAR(50) | 是 |  |
| pharmaceutical_id | INTEGER | 是 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| number | INTEGER | 是 |  |
| dosage | NUMERIC(18, 6) | 是 |  |
| dose_unit | VARCHAR(24) | 是 |  |
| frequency | VARCHAR(40) | 是 |  |
| route | VARCHAR(24) | 是 |  |
| duration_days | INTEGER | 是 |  |

## hoimsystem_prepaid_transaction

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| transaction_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| transaction_type | VARCHAR(20) | 否 |  |
| amount | NUMERIC(12, 2) | 否 |  |
| balance_after | NUMERIC(12, 2) | 否 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_prescription

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| prescription_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_score | INTEGER | 是 |  |
| review_comment | VARCHAR(500) | 是 |  |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_prescription_template

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| template_id | INTEGER | 否 | PK |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| name | VARCHAR(50) | 否 |  |
| items | TEXT | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_progress_note

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| note_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| note_date | DATE | 是 |  |
| content | TEXT | 是 |  |
| record_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_purchase_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| purchase_id | INTEGER | 否 | PK |
| order_no | VARCHAR(32) | 是 |  |
| supplier | VARCHAR(50) | 是 |  |
| total_amount | NUMERIC(12, 2) | 是 |  |
| status | INTEGER | 是 |  |
| create_by | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| approve_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| storage_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_purchase_order_item

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| item_id | INTEGER | 否 | PK |
| purchase_id | INTEGER | 是 | → hoimsystem_purchase_order.purchase_id |
| item_type | VARCHAR(10) | 是 |  |
| item_id_ref | INTEGER | 是 |  |
| item_name | VARCHAR(50) | 是 |  |
| quantity | INTEGER | 是 |  |
| unit_price | NUMERIC(12, 2) | 是 |  |
| total_price | NUMERIC(12, 2) | 是 |  |
| batch_no | VARCHAR(60) | 是 |  |
| expiry_date | DATE | 是 |  |
| location | VARCHAR(100) | 是 |  |
| received_quantity | INTEGER | 是 |  |

## hoimsystem_queue

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| queue_id | INTEGER | 否 | PK |
| queue_number | INTEGER | 是 |  |
| registration_uuid | VARCHAR(36) | 是 | → hoimsystem_registration.registration_uuid |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| type | INTEGER | 是 |  |
| status | INTEGER | 是 |  |
| call_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_referral

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| referral_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| from_department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| to_department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| referral_type | VARCHAR(10) | 是 |  |
| reason | VARCHAR(200) | 是 |  |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| applicant_id | INTEGER | 是 | → hoimsystem_users.user_id |
| reviewer_id | INTEGER | 是 | → hoimsystem_users.user_id |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| review_note | VARCHAR(200) | 是 |  |

## hoimsystem_registration

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| registration_uuid | VARCHAR(36) | 否 | PK |
| registration_id | INTEGER | 是 |  |
| schedule_id | INTEGER | 是 | → hoimsystem_doctor_schedule.schedule_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| specialist | INTEGER | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_registration_counter

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| counter_date | DATE | 否 | PK |
| next_number | INTEGER | 否 |  |

## hoimsystem_research_export_audit

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| audit_id | INTEGER | 否 | PK |
| user_id | INTEGER | 否 | → hoimsystem_users.user_id |
| table_name | VARCHAR(50) | 否 |  |
| row_count | INTEGER | 否 |  |
| anonymize | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_review

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| review_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| visit_id | VARCHAR(36) | 是 |  |
| score | INTEGER | 是 |  |
| comment | VARCHAR(500) | 是 |  |
| review_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_rx_review_rule

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| rule_id | INTEGER | 否 | PK |
| rule_type | VARCHAR(30) | 否 |  |
| drug_a | VARCHAR(100) | 是 |  |
| drug_b | VARCHAR(100) | 是 |  |
| min_dose | NUMERIC(12, 2) | 是 |  |
| max_dose | NUMERIC(12, 2) | 是 |  |
| max_daily_dose | NUMERIC(12, 2) | 是 |  |
| dose_unit | VARCHAR(24) | 是 |  |
| condition_json | TEXT | 是 |  |
| source | VARCHAR(100) | 是 |  |
| version | VARCHAR(30) | 是 |  |
| effective_from | DATE | 是 |  |
| effective_to | DATE | 是 |  |
| severity | INTEGER | 否 |  |
| message | VARCHAR(300) | 否 |  |
| status | INTEGER | 否 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| updated_by | INTEGER | 是 | → hoimsystem_users.user_id |

## hoimsystem_sample_tracking

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| tracking_id | VARCHAR(36) | 否 | PK |
| lab_order_id | VARCHAR(36) | 否 | → hoimsystem_lab_order.lab_order_id |
| stage | VARCHAR(40) | 否 |  |
| operator_id | INTEGER | 否 | → hoimsystem_users.user_id |
| event_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| note | VARCHAR(300) | 是 |  |

## hoimsystem_schedule_change_request

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| request_id | VARCHAR(36) | 否 | PK |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| schedule_id | INTEGER | 是 | → hoimsystem_doctor_schedule.schedule_id |
| request_type | VARCHAR(10) | 否 |  |
| target_date | DATE | 否 |  |
| extra_slots | INTEGER | 否 |  |
| reason | VARCHAR(200) | 否 |  |
| status | INTEGER | 否 |  |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| approver_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| approve_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_scheduler_job_state

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| job_name | VARCHAR(64) | 否 | PK |
| status | VARCHAR(16) | 否 |  |
| owner | VARCHAR(128) | 是 |  |
| last_started_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| last_finished_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| last_result_json | TEXT | 是 |  |
| last_error | VARCHAR(1000) | 是 |  |

## hoimsystem_shift_handover

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| handover_id | VARCHAR(36) | 否 | PK |
| shift_type | VARCHAR(20) | 否 |  |
| content | VARCHAR(2000) | 否 |  |
| status | INTEGER | 否 |  |
| handover_user_id | INTEGER | 否 | → hoimsystem_users.user_id |
| receiver_user_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| receive_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_skin_test_order

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| skin_test_id | VARCHAR(36) | 否 | PK |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 否 | → hoimsystem_doctor.doctor_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| dose | VARCHAR(50) | 否 |  |
| site | VARCHAR(30) | 否 |  |
| observe_minutes | INTEGER | 否 |  |
| status | INTEGER | 否 |  |
| result_note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| administer_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| observe_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_special_drug_register

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| register_id | VARCHAR(36) | 否 | PK |
| pharmaceutical_id | INTEGER | 否 | → hoimsystem_pharmaceutical.pharmaceutical_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| action | VARCHAR(10) | 否 |  |
| quantity | INTEGER | 否 |  |
| reason | VARCHAR(200) | 否 |  |
| status | INTEGER | 否 |  |
| applicant_id | INTEGER | 否 | → hoimsystem_users.user_id |
| checker_id | INTEGER | 是 | → hoimsystem_users.user_id |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| check_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_station_event

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| id | INTEGER | 否 | PK |
| task_id | VARCHAR(32) | 否 | → hoimsystem_station_task.id |
| version | INTEGER | 否 |  |
| action | VARCHAR(12) | 否 |  |
| actor | VARCHAR(32) | 否 |  |
| actor_name | VARCHAR(100) | 否 |  |
| note | VARCHAR(300) | 否 |  |
| happened_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_station_task

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| id | VARCHAR(32) | 否 | PK |
| station | VARCHAR(16) | 否 |  |
| record_id | VARCHAR(36) | 否 |  |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| kind | VARCHAR(24) | 否 |  |
| priority | INTEGER | 否 |  |
| active | INTEGER | 是 |  |
| version | INTEGER | 否 |  |
| creator | VARCHAR(32) | 否 |  |
| owner | VARCHAR(32) | 是 |  |
| owner_name | VARCHAR(100) | 是 |  |
| note | VARCHAR(300) | 否 |  |
| created_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| due_at | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| closed_at | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_structured_medical_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| record_type | INTEGER | 是 |  |
| chief_complaint | VARCHAR(300) | 是 |  |
| present_illness | TEXT | 是 |  |
| past_history | VARCHAR(500) | 是 |  |
| personal_history | VARCHAR(300) | 是 |  |
| family_history | VARCHAR(300) | 是 |  |
| physical_exam | TEXT | 是 |  |
| auxiliary_exam | TEXT | 是 |  |
| diagnosis | VARCHAR(300) | 是 |  |
| treatment_plan | TEXT | 是 |  |
| status | INTEGER | 是 |  |
| sign_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| update_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_surgery_application

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| application_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| surgery_name | VARCHAR(100) | 是 |  |
| surgery_code | VARCHAR(20) | 是 |  |
| surgery_level | INTEGER | 是 |  |
| anesthesia_type | VARCHAR(20) | 是 |  |
| scheduled_date | DATE | 是 |  |
| preop_diagnosis | VARCHAR(200) | 是 |  |
| surgery_indication | VARCHAR(500) | 是 |  |
| contraindication | VARCHAR(300) | 是 |  |
| status | INTEGER | 是 |  |
| approver_id | INTEGER | 是 | → hoimsystem_users.user_id |
| approve_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_surgery_nursing_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| record_id | VARCHAR(36) | 否 | PK |
| schedule_id | VARCHAR(36) | 否 | → hoimsystem_surgery_schedule.schedule_id |
| patient_id | INTEGER | 否 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 否 | → hoimsystem_users.user_id |
| phase | INTEGER | 否 |  |
| checklist | VARCHAR(1000) | 否 |  |
| instrument_count | VARCHAR(300) | 是 |  |
| specimen | VARCHAR(500) | 是 |  |
| wound_condition | VARCHAR(500) | 是 |  |
| note | VARCHAR(1000) | 是 |  |
| record_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |

## hoimsystem_surgery_schedule

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| schedule_id | VARCHAR(36) | 否 | PK |
| application_id | VARCHAR(36) | 是 | → hoimsystem_surgery_application.application_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| operating_room | VARCHAR(20) | 是 |  |
| surgery_date | DATE | 是 |  |
| start_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| end_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| surgeon_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| assistant_ids | VARCHAR(100) | 是 |  |
| anesthesiologist_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| scrub_nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| circulating_nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| status | INTEGER | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_temperature_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| temp_id | INTEGER | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| record_date | DATE | 是 |  |
| time_point | VARCHAR(5) | 是 |  |
| temperature | FLOAT | 是 |  |
| pulse | INTEGER | 是 |  |
| respiration | INTEGER | 是 |  |
| blood_pressure | VARCHAR(20) | 是 |  |
| stool_count | INTEGER | 是 |  |
| weight | FLOAT | 是 |  |
| intake | FLOAT | 是 |  |
| output | FLOAT | 是 |  |
| note | VARCHAR(100) | 是 |  |

## hoimsystem_timeslot

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| timeslot_id | INTEGER | 否 | PK |
| time | VARCHAR(20) | 是 |  |

## hoimsystem_transfusion_reaction

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| reaction_id | VARCHAR(36) | 否 | PK |
| request_id | VARCHAR(36) | 否 | → hoimsystem_blood_request.request_id |
| symptoms | VARCHAR(500) | 否 |  |
| severity | INTEGER | 否 |  |
| action_taken | VARCHAR(500) | 否 |  |
| reporter_id | INTEGER | 否 | → hoimsystem_users.user_id |
| report_time | TIMESTAMP WITHOUT TIME ZONE | 否 |  |
| status | INTEGER | 否 |  |

## hoimsystem_triage_record

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| triage_record_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| symptom | VARCHAR(500) | 是 |  |
| level | INTEGER | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| temperature | FLOAT | 是 |  |
| blood_pressure_systolic | INTEGER | 是 |  |
| blood_pressure_diastolic | INTEGER | 是 |  |
| pulse | INTEGER | 是 |  |
| status | INTEGER | 是 |  |
| note | VARCHAR(200) | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_users

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| user_id | INTEGER | 否 | PK |
| auth_subject | VARCHAR(32) | 否 |  |
| username | VARCHAR(20) | 是 |  |
| password | VARCHAR(128) | 是 |  |
| user_role | VARCHAR(20) | 是 |  |
| token_invalid_before | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_vital_sign

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| vital_id | INTEGER | 否 | PK |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| nurse_id | INTEGER | 是 | → hoimsystem_users.user_id |
| temperature | FLOAT | 是 |  |
| blood_pressure_systolic | INTEGER | 是 |  |
| blood_pressure_diastolic | INTEGER | 是 |  |
| pulse | INTEGER | 是 |  |
| weight | FLOAT | 是 |  |
| check_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |

## hoimsystem_ward

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| ward_id | INTEGER | 否 | PK |
| name | VARCHAR(50) | 是 |  |
| department_id | INTEGER | 是 | → hoimsystem_department.department_id |
| bed_count | INTEGER | 是 |  |
| nurse_station_phone | VARCHAR(11) | 是 |  |
| location | VARCHAR(50) | 是 |  |
| status | INTEGER | 是 |  |

## hoimsystem_ward_round

| 字段 | 类型 | 可空 | 键 |
| --- | --- | --- | --- |
| round_id | VARCHAR(36) | 否 | PK |
| admission_id | VARCHAR(36) | 是 | → hoimsystem_admission.admission_id |
| patient_id | INTEGER | 是 | → hoimsystem_patient.patient_id |
| doctor_id | INTEGER | 是 | → hoimsystem_doctor.doctor_id |
| round_type | INTEGER | 是 |  |
| content | TEXT | 是 |  |
| round_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
| create_time | TIMESTAMP WITHOUT TIME ZONE | 是 |  |
