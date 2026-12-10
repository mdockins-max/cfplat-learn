-- Wave 1 (Artifacts) rollback: drops ONLY the three studio artifact tables. The Artifacts repo itself is deleted separately
-- (DELETE /accounts/{a}/artifacts/namespaces/cfplat-studio/repos/cfplat-studio-outputs, then the namespace).
DROP TABLE IF EXISTS studio_artifact_attempts;
DROP TABLE IF EXISTS studio_artifact_commits;
DROP TABLE IF EXISTS studio_agent_outputs;
