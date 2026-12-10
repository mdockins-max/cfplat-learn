/**
 * Journey v5 model — one column grid shared by both modes ("Cloudflare platform" and "Multi-vendor").
 *
 * - Cloudflare boxes carry the zone CONFIG snapshot (API read 2026-11-01) and Ruleset Engine phase IDs,
 *   in the official execution order (https://developers.cloudflare.com/ruleset-engine/reference/phases-list/).
 * - Every box also names a REAL competing point product (names only, no logos) for the Multi-vendor view.
 *   The vendor mapping is an illustration of how many separate systems the same checks need; added hops and
 *   latency are illustrative, never a measurement of any vendor. Legal: names are factual references only.
 * - Simulated vendor log lines are templates filled from the real OBSERVED event (synthetic IPs only,
 *   203.0.113.0/24, RFC 5737). They are always labelled SIM in the UI.
 * Pure data + pure functions: imported by the UI (serialised to JSON) and by the tests.
 */

export type St = 'on' | 'always' | 'def' | 'off' | 'na';
export type Cloud = 'aws' | 'gcp';
/** Multi-vendor profiles: generic AWS / GCP stacks, plus an anonymized reference enterprise (see REF_MAP). */
export type Profile = Cloud | 'ref';
export type Cat = 'client' | 'network' | 'security' | 'sase' | 'compute' | 'storage' | 'ai' | 'ext';
export type ByCloud<T> = T | { aws: T; gcp: T };
/** inline: traffic passes through the vendor's network/proxy. oob: out-of-band (mirror / log ship). agent: script in the browser.
 *  edge: integration that runs inside another vendor's edge (no extra hop while idle). dc: runs in the customer cloud account. onprem: customer data center. */
export type VMode = 'inline' | 'oob' | 'agent' | 'edge' | 'dc' | 'onprem' | 'gap';

export interface Vendor {
	name: ByCloud<string>;
	sub: ByCloud<string>;
	mono: string;
	mode: VMode;
	/** where the traffic is when this vendor handles it (crossings are counted when this changes between inline hops) */
	net: string;
	/** terminates TLS for the request (counts toward TLS terminations) */
	tls?: boolean;
	orgs: ByCloud<string[]>;
	consoles: ByCloud<string[]>;
	logs: ByCloud<string[]>;
	/** SIM log line template; placeholders like {ip} {host} {path} {method} {status} {ms} {iso} … */
	log: ByCloud<string>;
	/** true when no public log schema was found, so the fields are generic */
	generic?: boolean;
}

export const pick = <T,>(v: ByCloud<T>, c: Cloud): T =>
	v !== null && typeof v === 'object' && !Array.isArray(v) && 'aws' in (v as object) && 'gcp' in (v as object) ? (v as { aws: T; gcp: T })[c] : (v as T);

/** Cloud services count as one vendor (AWS or Google). reCAPTCHA is also Google, so GCP mode has one fewer vendor. */
const AWS = { orgs: { aws: ['AWS'], gcp: ['Google'] }, consoles: { aws: ['AWS console'], gcp: ['Google Cloud console'] } };

/** A check with no product in the profile: zero vendors, consoles or logs, never an inline hop. */
function gap(sub: string): Vendor {
	return { name: 'No vendor in profile', sub, mono: '—', mode: 'gap', net: 'none', orgs: [], consoles: [], logs: [], log: '(gap) no product in this profile performs this check' };
}

export const VENDORS: Record<string, Vendor> = {
	infoblox: {
		name: 'Infoblox NIOS', sub: 'DNS grid', mono: 'IB', mode: 'onprem', net: 'onprem', orgs: ['Infoblox'], consoles: ['Infoblox Grid Manager'], logs: ['Infoblox syslog'],
		log: 'client @0x7f3a2c {ip}#{port} ({host}): query: {host} IN A + (10.20.0.53)',
	},
	prolexic: {
		name: 'Akamai Prolexic', sub: 'DDoS scrubbing · BGP', mono: 'AK', mode: 'inline', net: 'akamai', orgs: ['Akamai'], consoles: ['Akamai Control Center'], logs: ['Akamai SIEM'],
		log: 'prolexic.event dst={host} src={ip} action=forward attack=none', generic: true,
	},
	akamaitls: {
		name: 'Akamai edge TLS', sub: '+ DigiCert certs', mono: 'AK', mode: 'inline', net: 'akamai', tls: true, orgs: ['Akamai', 'DigiCert'], consoles: ['Akamai Control Center', 'DigiCert CertCentral'], logs: ['Akamai DataStream'],
		log: '{iso} edge reqHost={host} cliIP={ip} tlsVer=TLSv1.3 cipher=TLS_AES_128_GCM_SHA256 reqPath={path}', generic: true,
	},
	akamaipm: {
		name: 'Akamai Property Manager', sub: 'edge rules · behaviors', mono: 'AK', mode: 'inline', net: 'akamai', orgs: ['Akamai'], consoles: ['Akamai Control Center'], logs: ['Akamai DataStream'],
		log: '{iso} edge reqHost={host} reqMethod={method} reqPath={path} rule=default behaviors=origin,caching', generic: true,
	},
	queueit: {
		name: 'Queue-it', sub: 'waiting room · edge connector', mono: 'QI', mode: 'edge', net: 'edge', orgs: ['Queue-it'], consoles: ['Queue-it GO platform'], logs: ['Queue-it logs'],
		log: 'queueit.connector waitingroom=store-default action=pass queue=idle path={path}', generic: true,
	},
	salt: {
		name: 'Salt Security', sub: 'API discovery · mirrored traffic', mono: 'SA', mode: 'oob', net: 'oob', orgs: ['Salt Security'], consoles: ['Salt console'], logs: ['Salt alerts'],
		log: 'salt.api endpoint="{method} {path}" posture=ok anomaly=none source=mirror', generic: true,
	},
	akamaiaap: {
		name: 'Akamai App & API Protector', sub: 'HTTP DDoS · rate controls', mono: 'AK', mode: 'inline', net: 'akamai', orgs: ['Akamai'], consoles: ['Akamai Control Center'], logs: ['Akamai SIEM'],
		log: 'akamai.aap host={host} clientIP={ip} policy=default rateControl=pass action=allow', generic: true,
	},
	human: {
		name: 'HUMAN Bot Defender', sub: 'edge enforcer · risk API', mono: 'HU', mode: 'edge', net: 'edge', orgs: ['HUMAN'], consoles: ['HUMAN console'], logs: ['HUMAN data export'],
		log: 'human.enforcer host={host} ip={ip} risk_score={score} decision=allow', generic: true,
	},
	humansensor: {
		name: 'HUMAN sensor', sub: 'client-side JS signals', mono: 'HU', mode: 'agent', net: 'agent', orgs: ['HUMAN'], consoles: ['HUMAN console'], logs: ['HUMAN data export'],
		log: 'human.sensor page={path} signals=collected session=s-{rid}', generic: true,
	},
	tollbit: {
		name: 'TollBit', sub: 'AI bot paywall · CDN integration', mono: 'TB', mode: 'edge', net: 'edge', orgs: ['TollBit'], consoles: ['TollBit dashboard'], logs: ['TollBit analytics'],
		log: 'tollbit.edge path={path} agent=browser classification=human decision=forward', generic: true,
	},
	recaptcha: {
		name: 'Google reCAPTCHA', sub: 'siteverify · score', mono: 'rC', mode: 'agent', net: 'agent', orgs: ['Google'], consoles: ['reCAPTCHA admin console'], logs: ['reCAPTCHA metrics'],
		log: '{"success":true,"score":0.9,"action":"checkout","hostname":"{host}"}',
	},
	zpa: {
		name: 'Zscaler ZPA + Okta', sub: 'app connector + SSO', mono: 'ZS', mode: 'inline', net: 'zscaler', tls: true, orgs: ['Zscaler', 'Okta'], consoles: ['ZPA admin portal', 'Okta admin console'], logs: ['ZPA Log Streaming', 'Okta System Log'],
		log: 'zpa.user_activity app={host} policy=allow connector=ac-01 | okta eventType=user.authentication.sso outcome.result=SUCCESS', generic: true,
	},
	zia: { name: 'Zscaler ZIA', sub: 'secure web gateway', mono: 'ZS', mode: 'inline', net: 'zscaler', orgs: ['Zscaler'], consoles: ['ZIA admin portal'], logs: ['Zscaler NSS'], log: 'zia.web action=allowed url={host}{path}', generic: true },
	zdlp: { name: 'Zscaler DLP', sub: 'inline in ZIA · EDM', mono: 'ZS', mode: 'inline', net: 'zscaler', orgs: ['Zscaler'], consoles: ['ZIA admin portal'], logs: ['Zscaler NSS'], log: 'zia.dlp engine=none action=allow url={host}{path}', generic: true },
	zcc: { name: 'Zscaler Client Connector', sub: 'device agent', mono: 'ZS', mode: 'agent', net: 'agent', orgs: ['Zscaler'], consoles: ['Zscaler Client Connector portal'], logs: ['ZCC logs'], log: 'zcc.tunnel state=on', generic: true },
	zpaconn: { name: 'ZPA App Connector', sub: 'outbound connector', mono: 'ZS', mode: 'dc', net: 'dc', orgs: ['Zscaler'], consoles: ['ZPA admin portal'], logs: ['ZPA Log Streaming'], log: 'zpa.connector status=up', generic: true },
	akamaicdn: {
		name: 'Akamai Ion', sub: 'CDN · tiered distribution', mono: 'AK', mode: 'inline', net: 'akamai', orgs: ['Akamai'], consoles: ['Akamai Control Center'], logs: ['Akamai DataStream'],
		log: '{iso} edge reqHost={host} reqPath={path} cacheStatus=0 statusCode={status} tieredDistribution=on', generic: true,
	},
	akamaiew: {
		name: 'Akamai EdgeWorkers', sub: 'edge JavaScript', mono: 'AK', mode: 'inline', net: 'akamai', orgs: ['Akamai'], consoles: ['Akamai Control Center'], logs: ['Akamai DataStream'],
		log: 'edgeworker id=store-edge event=onClientRequest path={path} result=ok', generic: true,
	},
	akamaisr: {
		name: 'Akamai SureRoute', sub: 'route optimisation to origin', mono: 'AK', mode: 'inline', net: 'akamai', orgs: ['Akamai'], consoles: ['Akamai Control Center'], logs: ['Akamai DataStream'],
		log: 'sureroute race=complete best=overlay path={path}', generic: true,
	},
	alb: {
		name: { aws: 'AWS ALB rules', gcp: 'Cloud Load Balancing' }, sub: { aws: 'listener rules · target groups', gcp: 'URL map · backend services' }, mono: 'LB', mode: 'inline', net: 'dc', tls: true, ...AWS,
		logs: { aws: ['ALB access logs (S3)'], gcp: ['Cloud Logging'] },
		log: {
			aws: 'h2 {iso} app/alb-cfplat/50dc6c495c0c9188 {ip}:{port} 10.0.1.12:443 0.001 {sec} 0.000 {status} {status} 512 4096 "{method} https://{host}:443{path} HTTP/2.0"',
			gcp: '{"resource":{"type":"http_load_balancer"},"httpRequest":{"requestMethod":"{method}","requestUrl":"https://{host}{path}","status":{status},"latency":"{sec}s"}}',
		},
	},
	lambda: {
		name: { aws: 'AWS Lambda', gcp: 'Cloud Run functions' }, sub: 'serverless functions', mono: 'FN', mode: 'dc', net: 'dc', ...AWS,
		logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: {
			aws: 'REPORT RequestId: {uuid} Duration: {ms}.00 ms Billed Duration: {ms1} ms Memory Size: 512 MB Max Memory Used: 91 MB',
			gcp: '{"resource":{"type":"cloud_run_revision"},"httpRequest":{"requestMethod":"{method}","status":{status},"latency":"{sec}s"}}',
		},
	},
	stepfn: {
		name: { aws: 'AWS Step Functions', gcp: 'Google Workflows' }, sub: 'state machine', mono: 'SF', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: { aws: '{"type":"TaskStateEntered","details":{"name":"{step}"}}', gcp: '{"resource":{"type":"workflows.googleapis.com/Workflow"},"jsonPayload":{"step":"{step}"}}' },
	},
	ecs: {
		name: { aws: 'Amazon ECS', gcp: 'Cloud Run' }, sub: { aws: 'containers on Fargate', gcp: 'containers' }, mono: 'CT', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: 'container.log task=cli status=running', generic: true,
	},
	rds: {
		name: { aws: 'Amazon RDS', gcp: 'Cloud SQL' }, sub: 'PostgreSQL', mono: 'DB', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: 'LOG:  duration: {ms}.104 ms  statement: {sql}',
	},
	kvstore: {
		name: { aws: 'Amazon DynamoDB', gcp: 'Memorystore' }, sub: { aws: 'key-value cache', gcp: 'Redis cache' }, mono: 'KV', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudTrail data events'], gcp: ['Cloud Logging'] },
		log: { aws: '{"eventSource":"dynamodb.amazonaws.com","eventName":"{kvop}","awsRegion":"us-east-1","requestParameters":{"tableName":"cfplat-cache"}}', gcp: '{"resource":{"type":"redis_instance"},"jsonPayload":{"command":"{kvcmd} catalog:v1"}}' },
		generic: false,
	},
	s3: {
		name: { aws: 'Amazon S3', gcp: 'Cloud Storage' }, sub: 'egress billed', mono: 'S3', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['S3 server access logs'], gcp: ['Cloud Audit Logs'] },
		log: {
			aws: '79a59df900b949e5 cfplat-assets [{clf}] {ip} - 3E57427F3EXAMPLE REST.GET.OBJECT {key} "GET /{key} HTTP/1.1" 200 - 2048',
			gcp: '{"protoPayload":{"methodName":"storage.objects.get","resourceName":"projects/_/buckets/cfplat-assets/objects/{key}"}}',
		},
	},
	sqs: {
		name: { aws: 'Amazon SQS', gcp: 'Pub/Sub' }, sub: 'message queue', mono: 'MQ', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudTrail data events'], gcp: ['Cloud Audit Logs'] },
		log: { aws: '{"eventSource":"sqs.amazonaws.com","eventName":"SendMessage","awsRegion":"us-east-1"}', gcp: '{"protoPayload":{"methodName":"google.pubsub.v1.Publisher.Publish"}}' },
	},
	pinecone: { name: 'Pinecone', sub: 'vector database', mono: 'PC', mode: 'inline', net: 'pinecone', orgs: ['Pinecone'], consoles: ['Pinecone console'], logs: ['Pinecone metrics'], log: 'pinecone.query index=catalog topK=5', generic: true },
	kong: {
		name: 'Kong AI Gateway', sub: 'AI proxy plugin', mono: 'KG', mode: 'dc', net: 'dc', orgs: ['Kong'], consoles: ['Kong Konnect'], logs: ['Kong log plugin'],
		log: 'kong ai-proxy route=ai_demo provider={prov} model={model} latency={ms}ms', generic: true,
	},
	bedrock: {
		name: { aws: 'Amazon Bedrock', gcp: 'Vertex AI' }, sub: 'managed models', mono: 'AI', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['Bedrock invocation logs'], gcp: ['Cloud Logging'] },
		log: { aws: '{"modelId":"{model}","input":{"inputTokenCount":{tin}},"output":{"outputTokenCount":{tout}}}', gcp: '{"resource":{"type":"aiplatform.googleapis.com/Endpoint"},"jsonPayload":{"model":"{model}"}}' },
	},
	jscrambler: {
		name: 'Jscrambler', sub: 'Webpage Integrity', mono: 'JS', mode: 'agent', net: 'agent', orgs: ['Jscrambler'], consoles: ['Jscrambler platform'], logs: ['Jscrambler alerts'],
		log: 'jscrambler.wpi page={path} scripts=inventoried alerts=0', generic: true,
	},
	splunk: {
		name: 'Splunk + Cribl', sub: 'HEC · log pipeline', mono: 'SP', mode: 'oob', net: 'oob', orgs: ['Splunk', 'Cribl'], consoles: ['Splunk', 'Cribl Stream'], logs: ['Splunk HEC'],
		log: 'POST /services/collector/event {"sourcetype":"cfplat:http","event":{"host":"{host}","path":"{path}","status":{status}}}',
	},
	/* ---- vendors for the boxes added in the customer-profile pass (generic AWS / GCP profiles) ---- */
	gtm: { name: 'Google Tag Manager', sub: 'tags · consent via CMP', mono: 'GT', mode: 'agent', net: 'agent', orgs: ['Google'], consoles: ['Tag Manager'], logs: ['GA4 debug'], log: 'gtm.js container=GTM-XXXX consent=granted tags_fired=3', generic: true },
	l4lb: {
		name: { aws: 'AWS NLB', gcp: 'Cloud Load Balancing' }, sub: { aws: 'MQTT · behind Prolexic', gcp: 'TCP · behind Prolexic' }, mono: 'L4', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['NLB access logs (S3)'], gcp: ['Cloud Logging'] },
		log: 'tcp.flow listener=:8883 client={ip}:{port} bytes_in=512 bytes_out=4096 result=ok', generic: true,
	},
	sdwan: { name: 'Cisco Catalyst SD-WAN', sub: 'site IPsec · branches', mono: 'SW', mode: 'onprem', net: 'onprem', orgs: ['Cisco'], consoles: ['SD-WAN Manager'], logs: ['SD-WAN syslog'], log: 'sdwan.tunnel site=branch-001 ipsec=up path=internet', generic: true },
	spycloud: { name: 'SpyCloud', sub: 'breached-credential lookups · API', mono: 'SC', mode: 'oob', net: 'oob', orgs: ['SpyCloud'], consoles: ['SpyCloud portal'], logs: ['SpyCloud API logs'], log: 'spycloud.check user=hash:{rid} exposed=false source=api', generic: true },
	proofpoint: { name: 'Proofpoint', sub: 'Email Protection · SEG', mono: 'PP', mode: 'inline', net: 'proofpoint', orgs: ['Proofpoint'], consoles: ['Proofpoint admin'], logs: ['Proofpoint SIEM API'], log: 'pp.message disposition=deliver spamscore=0 phishscore=0', generic: true },
	casbv: { name: 'Defender for Cloud Apps', sub: 'Microsoft · API-mode CASB', mono: 'MS', mode: 'oob', net: 'oob', orgs: ['Microsoft'], consoles: ['Microsoft Defender portal'], logs: ['Defender advanced hunting'], log: 'CloudAppEvents Application="Microsoft 365" ActionType=none', generic: true },
	lbv: {
		name: { aws: 'Route 53 + ALB', gcp: 'Cloud Load Balancing' }, sub: { aws: 'DNS failover · target groups', gcp: 'global backends · health checks' }, mono: 'LB', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['ALB access logs (S3)'], gcp: ['Cloud Logging'] },
		log: 'lb.pick pool=primary healthy=2/2 target=10.0.1.12:443', generic: true,
	},
	mailsend: {
		name: { aws: 'Amazon SES', gcp: 'SendGrid' }, sub: 'transactional email', mono: 'EM', mode: 'dc', net: 'dc', orgs: { aws: ['AWS'], gcp: ['Twilio SendGrid'] }, consoles: { aws: ['AWS console'], gcp: ['SendGrid console'] }, logs: { aws: ['SES event publishing'], gcp: ['SendGrid event webhook'] },
		log: 'mail.send to=synthetic@example.com template=order-confirmation status=queued', generic: true,
	},
	cloudinary: { name: 'Cloudinary', sub: 'image transforms', mono: 'CL', mode: 'inline', net: 'cloudinary', orgs: ['Cloudinary'], consoles: ['Cloudinary console'], logs: ['Cloudinary usage reports'], log: 'cloudinary.deliver public_id=products/p-mug w_400,f_auto status=200', generic: true },
	agentrt: {
		name: { aws: 'Bedrock AgentCore', gcp: 'Vertex AI Agent Engine' }, sub: 'managed agent runtime', mono: 'AG', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: 'agent.session invoke runtime=concierge status=ok', generic: true,
	},
	evstream: {
		name: { aws: 'Amazon MSK', gcp: 'Pub/Sub' }, sub: { aws: 'managed Kafka', gcp: 'topics + subscriptions' }, mono: 'ST', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Audit Logs'] },
		log: { aws: 'kafka.produce topic=restaurant-events partition=0 offset={uuid}', gcp: '{"protoPayload":{"methodName":"google.pubsub.v1.Publisher.Publish"}}' },
		generic: true,
	},
	headless: {
		name: { aws: 'Lambda + Chromium', gcp: 'Cloud Run + Chrome' }, sub: 'headless, self-run', mono: 'HB', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: 'chromium.pdf pages=2 bytes=48213 duration_ms=1834 status=ok', generic: true,
	},
	gitrepo: {
		name: { aws: 'S3 Versioning', gcp: 'GCS versioning' }, sub: 'versions, not Git', mono: 'VR', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudTrail data events'], gcp: ['Cloud Audit Logs'] },
		log: { aws: 'REST.PUT.OBJECT outputs/drinks.md versionId=3HL4kqtJlcpXroDTDmJ+rmSpXd3dIbrHY 200', gcp: '{"protoPayload":{"methodName":"storage.objects.create"},"resourceName":"outputs/drinks.md#1793650000000"}' },
		generic: true,
	},
	codeinterp: {
		name: { aws: 'Code Interpreter', gcp: 'Code Execution' }, sub: { aws: 'Bedrock AgentCore', gcp: 'Agent Engine sandbox' }, mono: 'CI', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs', 'CloudTrail'], gcp: ['Cloud Logging'] },
		log: { aws: 'codeInterpreter.executeCode session={uuid} language=javascript status=COMPLETED', gcp: 'codeExecution.executeCode sandbox={uuid} status=OK' },
		generic: true,
	},
	managedrag: {
		name: { aws: 'Knowledge Bases', gcp: 'RAG Engine' }, sub: { aws: 'Bedrock · managed RAG', gcp: 'Vertex AI · managed RAG' }, mono: 'KB', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs', 'CloudTrail'], gcp: ['Cloud Logging'] },
		log: { aws: 'bedrock.retrieve knowledgeBase=handbook numberOfResults=4 status=200', gcp: 'ragEngine.retrieveContexts corpus=handbook topK=4 status=OK' },
		generic: true,
	},
	lakehouse: {
		name: { aws: 'Firehose + S3 Tables', gcp: 'BigQuery (Iceberg)' }, sub: { aws: 'Iceberg · Athena SQL', gcp: 'BigLake Iceberg' }, mono: 'LH', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudTrail', 'Athena query history'], gcp: ['Cloud Audit Logs'] },
		log: { aws: 'athena.query state=SUCCEEDED data_scanned_bytes=10485760 table=journey.events', gcp: 'bigquery.jobs.query state=DONE totalBytesProcessed=10485760 table=journey.events' },
		generic: true,
	},
	dbproxy: {
		name: { aws: 'Amazon RDS Proxy', gcp: 'Cloud SQL Auth Proxy' }, sub: 'connection pooling', mono: 'PX', mode: 'dc', net: 'dc', ...AWS, logs: { aws: ['CloudWatch Logs'], gcp: ['Cloud Logging'] },
		log: 'proxy.pool borrowed=1 idle=9 target=db-primary', generic: true,
	},

	/* ---- reference enterprise profile (anonymized: generic vendor names only, no customer identifiers) ---- */
	refdns: {
		name: 'Lumen DNS + Infoblox', sub: 'carrier NS · on-prem', mono: 'DN', mode: 'onprem', net: 'onprem', orgs: ['Lumen', 'Infoblox', 'AWS'], consoles: ['Lumen DNS portal', 'Infoblox Grid Manager', 'AWS console'], logs: ['Infoblox syslog', 'Route 53 query logs'],
		log: 'client @0x7f3a2c {ip}#{port} ({host}): query: {host} IN A + (10.20.0.53)',
	},
	refinfoblox: { name: 'Infoblox Grid', sub: 'hidden primary', mono: 'IB', mode: 'onprem', net: 'onprem', orgs: ['Infoblox'], consoles: ['Infoblox Grid Manager'], logs: ['Infoblox syslog'], log: 'named[2211]: zone transfer serial=2026110101 to secondary ok', generic: true },
	refshield: { name: 'AWS Shield Standard', sub: 'L3/4 · on CloudFront', mono: 'SH', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['CloudWatch metrics'], log: 'shield.metric DDoSDetected=0 resource=cloudfront-distribution', generic: true },
	refcf: {
		name: 'Amazon CloudFront', sub: '+ GlobalSign certs · TLS', mono: 'CF', mode: 'inline', net: 'cloudfront', tls: true, orgs: ['AWS', 'GlobalSign'], consoles: ['AWS console', 'GlobalSign Atlas'], logs: ['CloudFront standard logs'],
		log: '{iso} IAD89-C1 4096 {ip} {method} d111111abcdef8.cloudfront.net {path} {status} - Mozilla/5.0 - - Miss - https TLSv1.3',
	},
	refcffn: { name: 'CloudFront Functions', sub: 'viewer request / response code', mono: 'FN', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['CloudWatch Logs'], log: 'cf.function name=edge-rules event=viewer-request uri={path} result=continue', generic: true },
	refcfbeh: { name: 'CloudFront behaviors', sub: 'origin selection · cache policy', mono: 'CF', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['CloudFront standard logs'], log: 'cf.behavior path_pattern=/* origin=alb-origin cache_policy=CachingDisabled', generic: true },
	refcdn: { name: 'Amazon CloudFront', sub: 'cache · Origin Shield', mono: 'CF', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['CloudFront standard logs'], log: '{iso} IAD89-C1 {ip} {method} {path} {status} x-edge-result-type=Miss origin-shield=us-east-1' },
	reflambdaedge: { name: 'Lambda@Edge', sub: 'edge functions', mono: 'LE', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['CloudWatch Logs'], log: 'REPORT RequestId: {uuid} Duration: 3.10 ms Billed Duration: 4 ms Memory Size: 128 MB' },
	refawswaf: { name: 'AWS WAF', sub: 'rate-based rules', mono: 'WF', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['AWS WAF logs'], log: '{"action":"ALLOW","terminatingRuleId":"Default_Action","httpRequest":{"clientIp":"{ip}","uri":"{path}","httpMethod":"{method}"}}' },
	refbotctl: { name: 'AWS WAF Bot Control', sub: 'bot signatures · targeted rules', mono: 'BC', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['AWS WAF logs'], log: '{"action":"ALLOW","labels":[{"name":"awswaf:managed:aws:bot-control:signal:non_browser_user_agent"}],"httpRequest":{"clientIp":"{ip}"}}' },
	refcaptcha: { name: 'AWS WAF CAPTCHA', sub: 'challenge action', mono: 'CA', mode: 'agent', net: 'agent', orgs: ['AWS'], consoles: ['AWS console'], logs: ['AWS WAF logs'], log: '{"action":"CAPTCHA","captchaResponse":{"responseCode":0,"solveTimestamp":1793560000}}' },
	refawswafc: { name: 'AWS WAF', sub: 'custom rules · rate-based', mono: 'WF', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['AWS WAF logs'], log: '{"action":"ALLOW","terminatingRuleId":"Default_Action","ruleGroupList":[],"httpRequest":{"clientIp":"{ip}","uri":"{path}","httpMethod":"{method}"}}' },
	refawswafm: { name: 'AWS WAF', sub: 'managed rule groups', mono: 'WF', mode: 'inline', net: 'cloudfront', orgs: ['AWS'], consoles: ['AWS console'], logs: ['AWS WAF logs'], log: '{"action":"ALLOW","ruleGroupList":[{"ruleGroupId":"AWS#AWSManagedRulesCommonRuleSet","terminatingRule":null}],"httpRequest":{"clientIp":"{ip}"}}' },
	refsonic: {
		name: 'SonicWall CSE + Okta', sub: 'ZTNA (CSE) + SSO', mono: 'SW', mode: 'inline', net: 'sonicwall', tls: true, orgs: ['SonicWall', 'Okta'], consoles: ['Cloud Secure Edge console', 'Okta admin console'], logs: ['Cloud Secure Edge events', 'Okta System Log'],
		log: 'cse.access service={host} trust=high decision=allow | okta eventType=user.authentication.sso outcome.result=SUCCESS', generic: true,
	},
	refforti: { name: 'Fortinet FortiGate', sub: 'site firewall · web filter', mono: 'FG', mode: 'inline', net: 'fortinet', orgs: ['Fortinet'], consoles: ['FortiManager'], logs: ['FortiAnalyzer'], log: 'type="utm" subtype="webfilter" action="passthrough" hostname="{host}" srcip=10.20.1.15', generic: true },
	refforticlient: { name: 'FortiClient + CSE agent', sub: 'two device agents', mono: 'FC', mode: 'agent', net: 'agent', orgs: ['Fortinet', 'SonicWall'], consoles: ['FortiClient EMS', 'Cloud Secure Edge console'], logs: ['FortiClient EMS logs'], log: 'fortiepp.vpn state=connected | cse.app trust=high', generic: true },
	refcseconn: { name: 'CSE Connector', sub: 'outbound app connector', mono: 'SW', mode: 'dc', net: 'dc', orgs: ['SonicWall'], consoles: ['Cloud Secure Edge console'], logs: ['Cloud Secure Edge events'], log: 'cse.connector status=healthy services=12', generic: true },
	refwan: { name: 'FortiGate SD-WAN', sub: 'site IPsec VPNs', mono: 'FG', mode: 'onprem', net: 'onprem', orgs: ['Fortinet'], consoles: ['FortiManager'], logs: ['FortiAnalyzer'], log: 'type="event" subtype="vpn" action="tunnel-up" vpntunnel="site-hub-01"', generic: true },
	refeks: {
		name: 'Amazon EKS + Envoy', sub: 'APIs · Vercel UI', mono: 'EK', mode: 'dc', net: 'aws', orgs: ['AWS', 'Vercel'], consoles: ['AWS console', 'Vercel dashboard'], logs: ['CloudWatch Logs', 'Vercel logs'],
		log: '[{iso}] "{method} {path} HTTP/2" {status} - 0 4096 {ms} {ms} "{ip}" "Mozilla/5.0" "{uuid}" "{host}" "10.0.1.12:8080"',
	},
	refk8s: { name: 'Amazon EKS', sub: 'K8s · K3s at sites', mono: 'K8', mode: 'dc', net: 'aws', orgs: ['AWS'], consoles: ['AWS console'], logs: ['CloudWatch Logs'], log: 'kubelet pod=cli-runner phase=Running node=ip-10-0-2-17', generic: true },
	refpscale: { name: 'PlanetScale', sub: 'MySQL · in POC', mono: 'PS', mode: 'inline', net: 'planetscale', orgs: ['PlanetScale'], consoles: ['PlanetScale console'], logs: ['PlanetScale Insights'], log: 'insights.query {sql} rows=1 time={ms}ms', generic: true },
	refvertex: { name: 'Google Vertex AI', sub: 'Gemini · standard', mono: 'VX', mode: 'dc', net: 'gcp', orgs: ['Google'], consoles: ['Google Cloud console'], logs: ['Cloud Logging'], log: '{"resource":{"type":"aiplatform.googleapis.com/Endpoint"},"jsonPayload":{"model":"gemini","tokens":"{tin}/{tout}"}}' },
	refvsearch: { name: 'Vertex AI Vector Search', sub: 'inferred', mono: 'VS', mode: 'dc', net: 'gcp', orgs: ['Google'], consoles: ['Google Cloud console'], logs: ['Cloud Logging'], log: 'vectorsearch.findNeighbors index=catalog k=5', generic: true },
	refsplunk: {
		name: 'Splunk + Datadog', sub: 'Vector → Databricks', mono: 'SP', mode: 'oob', net: 'oob', orgs: ['Splunk', 'Datadog', 'Databricks'], consoles: ['Splunk', 'Datadog', 'Databricks'], logs: ['Splunk HEC', 'Datadog Logs'],
		log: 'POST /services/collector/event {"sourcetype":"edge:http","event":{"host":"{host}","path":"{path}","status":{status}}}',
	},
	refhibp: { name: 'Have I Been Pwned', sub: 'domain breach alerts · not inline', mono: 'HB', mode: 'oob', net: 'oob', orgs: ['Have I Been Pwned'], consoles: ['HIBP domain search'], logs: ['HIBP email notifications'], log: 'hibp.domain notification breaches=0 (out-of-band; no per-request check)', generic: true },
	refonetrust: { name: 'OneTrust', sub: 'cookie consent banner', mono: 'OT', mode: 'agent', net: 'agent', orgs: ['OneTrust'], consoles: ['OneTrust admin'], logs: ['OneTrust consent receipts'], log: 'onetrust.consent groups=C0001,C0002 receipt=r-{rid}', generic: true },
	refdefender: { name: 'Defender for Office 365', sub: 'inferred · direct to M365', mono: 'MS', mode: 'inline', net: 'microsoft', orgs: ['Microsoft'], consoles: ['Microsoft Defender portal'], logs: ['Defender advanced hunting'], log: 'EmailEvents DeliveryAction=Delivered ThreatTypes=""', generic: true },
	refwiz: { name: 'Wiz', sub: 'cloud posture · part CASB', mono: 'WZ', mode: 'oob', net: 'oob', orgs: ['Wiz'], consoles: ['Wiz portal'], logs: ['Wiz issues API'], log: 'wiz.issue severity=none resource=s3-bucket status=resolved', generic: true },
	refalb: { name: 'AWS ALB + Envoy', sub: 'L7 load balancing', mono: 'LB', mode: 'dc', net: 'aws', tls: true, orgs: ['AWS'], consoles: ['AWS console'], logs: ['ALB access logs (S3)'], log: 'h2 {iso} app/alb-store/50dc6c495c0c9188 {ip}:{port} 10.0.1.12:443 0.001 {sec} 0.000 {status} {status}' },
	refnlb: { name: 'AWS NLB', sub: 'L4 · no MQTT-aware edge', mono: 'L4', mode: 'dc', net: 'aws', orgs: ['AWS'], consoles: ['AWS console'], logs: ['NLB access logs (S3)'], log: 'tls 2.0 {iso} net/nlb-mqtt/1a2b3c {ip}:{port} 10.0.3.9:8883 1 2 512 4096', generic: true },
	refemail: { name: 'Three mail senders', sub: 'SES·SendGrid·Mailgun', mono: 'EM', mode: 'dc', net: 'dc', orgs: ['AWS', 'Twilio SendGrid', 'Mailgun'], consoles: ['AWS console', 'SendGrid console', 'Mailgun console'], logs: ['SES events', 'SendGrid webhook', 'Mailgun events'], log: 'mail.send to=synthetic@example.com template=order-confirmation status=queued', generic: true },
	refdatabricks: { name: 'Vector → Databricks', sub: 'lakehouse pipeline', mono: 'DB', mode: 'oob', net: 'oob', orgs: ['Databricks'], consoles: ['Databricks'], logs: ['Databricks audit logs'], log: 'databricks.sql statement=SELECT hop, count(*) FROM journey.events status=FINISHED', generic: true },
	refimages: { name: 'CloudFront + S3', sub: 'pre-built variants', mono: 'S3', mode: 'dc', net: 'aws', orgs: ['AWS'], consoles: ['AWS console'], logs: ['S3 server access logs'], log: 'REST.GET.OBJECT products/p-mug-400w.webp "GET /products/p-mug-400w.webp HTTP/1.1" 200', generic: true },

	/* ---- honest gaps: no product in the reference profile performs this check ---- */
	gap_wroom: gap('waiting room · none in profile'),
	gap_api: gap('API discovery / schema'),
	gap_aicrawl: gap('AI crawler control'),
	gap_precursor: gap('client-side bot signals'),
	gap_dlp: gap('inline DLP · open question'),
	gap_sdd: gap('response data leaks'),
	gap_wafresp: gap('response-side WAF'),
	gap_csp: gap('client-side scripts'),
	gap_argo: gap('origin path optimisation'),
	gap_pool: gap('direct DB, no pooling'),
	gap_agents: gap('stateful agent runtime'),
	gap_stream: gap('replayable event stream'),
	gap_headless: gap('headless browser'),
	gap_artifacts: gap('versioned artifact repo'),
	gap_sandbox: gap('code sandbox for agents'),
	gap_aisearch: gap('managed RAG / search'),
	gap_llm: gap('LLM gateway · requested'),
};

export interface PhaseRow {
	label: string;
	pid: string;
	st: St;
	note: string;
	/** the competitor mechanism shown in Multi-vendor mode */
	vlabel: string;
}
export interface JBox {
	id: string;
	col: string;
	label: string;
	pid: string;
	cat: Cat;
	icon?: string;
	glyph?: string;
	st: St;
	note: string;
	rows?: PhaseRow[];
	v: string | null;
	vsub?: ByCloud<string>;
	ph4?: boolean;
	cfg?: boolean;
	/** Cloudflare service the platform demo does not run yet (shown as PLANNED; never animated, never counted) */
	plan?: boolean;
	/** sprawl-only node (hidden in Cloudflare mode) */
	sprawlOnly?: boolean;
	sub?: string;
	x: number;
	top: number;
	w: number;
	h: number;
	/** response-row boxes render on two lines */
	resp?: boolean;
	/** AI Gateway: small DLP / GUARD / ROUTE indicators along the bottom edge (lit only from real event detail) */
	chips?: boolean;
}

export interface JCol {
	id: string;
	label: string;
	x: number;
	w: number;
}

export const VIEW = { w: 1940, h: 790, respTop: 642, respH: 66 };

export const COLS: JCol[] = [
	{ id: 'client', label: 'CLIENT', x: 24, w: 136 },
	{ id: 'network', label: 'NETWORK', x: 192, w: 150 },
	{ id: 'pre', label: 'RULES · PRE-SECURITY', x: 382, w: 180 },
	{ id: 'appsec', label: 'APPLICATION SECURITY', x: 602, w: 180 },
	{ id: 'zt', label: 'ZERO TRUST', x: 822, w: 150 },
	{ id: 'cdn', label: 'CDN · RULES POST-SECURITY', x: 1012, w: 180 },
	{ id: 'compute', label: 'COMPUTE', x: 1240, w: 150 },
	{ id: 'storage', label: 'STORAGE', x: 1410, w: 150 },
	{ id: 'ai', label: 'AI', x: 1580, w: 160 },
	{ id: 'ext', label: 'THIRD-PARTY', x: 1790, w: 130 },
];

const BOX_H = 56;
const GAP = 14;
const TOP0 = 92;
export const groupH = (rows: number): number => 32 + rows * 16 + 10;

type BoxSpec = Omit<JBox, 'x' | 'top' | 'w' | 'h'> & { top?: number; h?: number };

/* ---------- edge columns (stacked top → bottom in phase order) ---------- */
const EDGE_SPECS: BoxSpec[] = [
	{ id: 'ddos4', col: 'network', label: 'DDoS L3/4', pid: 'ddos_l4', cat: 'security', icon: 'ddos', st: 'always', v: 'prolexic', note: 'Network-layer DDoS Attack Protection (phase ddos_l4). Always on, unmetered. Network-layer phases "apply to packets received on the Cloudflare global network" (phases list), so this runs before anything else: it screens the DNS query sent to Cloudflare\'s authoritative nameservers and then every TCP/QUIC packet of the HTTPS connection. Drawn once, first.' },
	{ id: 'dns', col: 'network', label: 'DNS', pid: 'resolve · proxied zone', cat: 'network', icon: 'dns', st: 'always', v: 'infoblox', note: 'Cloudflare authoritative DNS answers with an anycast address for the proxied hostname (md2labs.com is a proxied Enterprise zone). The query packets already passed network-layer DDoS protection. Path only: DNS resolution is not observed by the Worker.' },
	{ id: 'tls', col: 'network', label: 'SSL/TLS', pid: 'edge TLS termination', cat: 'security', icon: 'ssl', st: 'on', v: 'akamaitls', note: 'Min TLS 1.2, TLS 1.3 on, SSL mode Full, Always Use HTTPS on. TLS version, protocol and colo are OBSERVED from request.cf.' },
	{ id: 'spectrum', col: 'network', label: 'Spectrum', pid: 'L4 · TCP / MQTT', cat: 'network', glyph: 'cloud', st: 'off', plan: true, v: 'l4lb', note: 'PLANNED. Spectrum proxies TCP/UDP (for example MQTT for IoT devices) with DDoS protection. md2labs.com has 0 Spectrum apps (API, 2026-11-01); entitlement not verified.' },
	{ id: 'wan', col: 'network', label: 'Cloudflare WAN', pid: 'site IPsec / GRE', cat: 'sase', glyph: 'cloud', st: 'off', plan: true, v: 'sdwan', note: 'PLANNED. Cloudflare WAN (formerly Magic WAN) connects sites over IPsec/GRE so branch traffic gets Gateway and firewall policy without branch appliances. Documented third-party setup includes FortiGate. No sites or tunnels on this account; entitlement not verified.' },

	{ id: 'rpre', col: 'pre', label: 'Rules', sub: 'pre-security', pid: '3 phases', cat: 'network', glyph: 'rules', st: 'def', v: 'akamaipm', note: '', rows: [
		{ label: 'Single Redirects', pid: 'http_request_dynamic_redirect', st: 'off', note: 'No rules.', vlabel: 'redirect rule' },
		{ label: 'URL normalization', pid: 'http_request_sanitize', st: 'def', note: 'Ruleset present with 0 rules, so the zone default normalization applies.', vlabel: 'path normalization' },
		{ label: 'URL Rewrite', pid: 'http_request_transform', st: 'off', note: 'No rules.', vlabel: 'path rewrite' },
	] },
	{ id: 'wroom', col: 'pre', label: 'Waiting Room', pid: 'internal phase', cat: 'network', icon: 'waitingroom', st: 'off', v: 'queueit', note: 'No waiting rooms on the zone.' },
	{ id: 'apidet', col: 'pre', label: 'API Shield · detect', pid: 'internal detection †', cat: 'security', icon: 'apishield', st: 'def', v: 'salt', note: 'CONFIG 2026-11-04: 66 saved operations across the 8 demo hosts, labelled (cf-llm, cf-log-in, cf-sign-up, cf-add-cart, cf-purchase, cf-add-payment, cf-check-value + cfplat-* labels). Session identifiers: Access cookie CF_Authorization and service-token header cf-access-client-id (plus x-session-id for api-demo). 8 uploaded OpenAPI schemas (one per host), validation enabled: the always-on detection cf.schema_validation.uploaded.violated is set here for later phases. AI Security for Apps scores cf-llm endpoints (cf.llm.prompt.injection_score). Volumetric Abuse Detection learns per-session rates from this traffic.' },
	{ id: 'leaked', col: 'pre', label: 'Leaked credentials', pid: 'internal detection · credentials', cat: 'security', glyph: 'fingerprint', st: 'on', v: 'spycloud', note: 'CONFIG: leaked credentials detection is enabled on md2labs.com (API, 2026-11-01). It checks username/password pairs in login requests against known breaches (hashed comparison) and exposes the result to WAF rules; it does not block on its own. Shown with the other detections.' },
	{ id: 'rcfg', col: 'pre', label: 'Rules', sub: 'config · origin', pid: '2 phases', cat: 'network', glyph: 'rules', st: 'off', v: 'akamaipm', note: '', rows: [
		{ label: 'Configuration Rules', pid: 'http_config_settings', st: 'off', note: 'No rules.', vlabel: 'per-path settings' },
		{ label: 'Origin Rules', pid: 'http_request_origin', st: 'off', note: 'No rules.', vlabel: 'origin selection' },
	] },

	{ id: 'ddos7', col: 'appsec', label: 'HTTP DDoS', pid: 'ddos_l7 *', cat: 'security', icon: 'ddos', st: 'always', v: 'akamaiaap', note: '* Listed at this position for configuration only. HTTP DDoS mitigation is always on and its rules do not execute at this stage.' },
	{ id: 'wafc', col: 'appsec', label: 'WAF', sub: 'custom · rate limiting', pid: '2 phases', cat: 'security', icon: 'waf', st: 'on', v: 'akamaiaap', vsub: 'custom rules · rate policies', note: '', rows: [
		{ label: 'Custom rules', pid: 'http_request_firewall_custom', st: 'on', note: '14 rules. Before the cfplat skip rule: #1 AI Security for Apps (cf.llm.prompt.injection_score lt 20 → Block on portal/store/bank chat) and #2 API Shield schema violation (cf.schema_validation.uploaded.violated → Log, Block after a clean pass). The skip rule then skips the legacy demo rules (including bot-score rules) for the cfplat hostnames.', vlabel: 'custom security rules' },
		{ label: 'Rate limiting', pid: 'http_ratelimit', st: 'on', note: 'API Shield per-session limits (CONFIG 2026-11-04), counted by the Access session cookie, JSON 429 at the edge: LLM/chat 20/min, writes 60/min, API reads incl. polling 300/min; api.md2labs.com 120/min per service token. All sit above the apps\' own limits. Legacy: the 404 rule excludes cfplat hosts; POST /api/login is not a demo path.', vlabel: 'rate limiting rules' },
	] },
	{ id: 'apimit', col: 'appsec', label: 'API Shield · mitigate', pid: 'internal mitigation ‡', cat: 'security', icon: 'apishield', st: 'def', v: 'salt', vsub: 'blocks via WAF integration', note: 'API Shield mitigation runs through WAF rules (WAF box): the schema-violation custom rule (Log for now) and the per-session rate limits. Shown as pass-through because no separate inline hop exists.' },
	{ id: 'wafm', col: 'appsec', label: 'WAF Managed Rules', pid: 'http_request_firewall_managed', cat: 'security', icon: 'waf', st: 'on', v: 'akamaiaap', vsub: 'Adaptive Security Engine', note: '2 managed rulesets execute with expression true, so they apply to every request.' },
	{ id: 'bots', col: 'appsec', label: 'Bot Management', pid: 'http_request_sbfm', cat: 'security', icon: 'bot', st: 'on', v: 'human', note: 'Enterprise Bot Management scores every request (score OBSERVED via request.cf.botManagement). This zone enforces scores in WAF custom rules, which are skipped for cfplat hosts: scored, not enforced.' },
	{ id: 'aicrawl', col: 'appsec', label: 'AI Crawl Control', pid: 'AI bots · block', cat: 'security', glyph: 'crawl', st: 'on', v: 'tollbit', note: 'ai_bots_protection is set to block, so verified AI crawlers are blocked. Managed robots.txt is off. Browsers are unaffected. Not a separate ruleset phase; shown after Bot Management.' },
	{ id: 'precursor', col: 'appsec', label: 'Precursor', pid: 'client-side signals', cat: 'security', glyph: 'fingerprint', st: 'on', v: 'humansensor', note: 'Precursor is on (confirmed by the account owner; mode not in the API snapshot). NOT an inline hop: Cloudflare injects the Precursor script into HTML pages, it runs in the browser for the whole session, and its signals go to Cloudflare. In Armed mode they feed the bot score and cf_clearance that Bot Management evaluates (http_request_sbfm) on later requests; in Monitor mode they are only collected (docs: cloudflare-challenges/precursor). So the request never passes "through" this box: it lights beside Bot Management as a signal source, and Access follows the bot phase directly.' },

	{ id: 'access', col: 'zt', label: 'Access', pid: 'internal · app check', cat: 'sase', icon: 'access', st: 'on', v: 'zpa', note: 'Cloudflare Access application check: an internal phase right after the bot phase (http_request_sbfm) and before Bulk Redirects, per the official phases list. Enforcement and handling run in later internal phases, after Bulk Redirects. Every cfplat Worker also verifies the Access JWT itself (deny by default). Access denials and logins happen before any Worker runs, so they are replayed from Access login analytics (Policy feed, DELAYED-ANALYTICS), never shown as OBSERVED.' },
	{ id: 'warp4', col: 'zt', label: 'WARP', pid: '4B · test device', cat: 'sase', icon: 'warp', st: 'on', cfg: true, v: 'zcc', note: 'Cloudflare One Client (WARP) on a Windows VM (bridged networking), enrolled into your-team as you@example.com. zt.md2labs.com/device is its own Access app that REQUIRES the Gateway posture check, so only an enrolled device can open it.' },
	{ id: 'gateway4', col: 'zt', label: 'Gateway', pid: '4B · device path', cat: 'sase', icon: 'gateway', st: 'on', cfg: true, v: 'zia', note: 'Secure Web Gateway, device path. cfplat-demo-block-social (HTTP, precedence 7020, category 149) blocks social media for you@example.com only, ahead of the existing org-wide Isolate Social Networks rule (8000). Gateway acts before traffic reaches md2labs.com, so hits are replayed on the device lane (Browser → WARP → Gateway) from Gateway analytics by the Policy feed, labelled DELAYED-ANALYTICS, never OBSERVED.' },
	{ id: 'dlp4', col: 'zt', label: 'DLP', pid: '4B · device path', cat: 'sase', icon: 'dlp', st: 'on', cfg: true, v: 'zdlp', note: 'Cloudflare DLP inside Gateway HTTP inspection (TLS decryption is on). Profile cfplat-demo-confidential (synthetic marker: CFPLT-DEMO-SECRET plus 8 random characters), rule cfplat-demo-dlp (precedence 7010, block), test identity only. Try it from zt.md2labs.com/device on the enrolled VM. Hits are replayed on the device lane (Browser → WARP → Gateway → DLP) from Gateway analytics, labelled DELAYED-ANALYTICS.' },
	{ id: 'tunnel4', col: 'zt', label: 'Tunnel', pid: '4C · WARP only', cat: 'sase', icon: 'tunnel', st: 'on', cfg: true, v: 'zpaconn', note: 'Remotely-managed tunnel cfplat-private. cloudflared 2026.10.7 runs in a Cloudflare Container (lite, started on demand from zt.md2labs.com/cli, auto-stop). Hostname route wiki.private.md2labs.com: no public DNS, reachable only from WARP devices through Gateway, behind an Access private-hostname app. Tunnel traffic never passes through a cfplat Worker, so it is not OBSERVED here.' },
	{ id: 'emailsec', col: 'zt', label: 'Email Security', pid: 'inbound mail · API / MX', cat: 'sase', glyph: 'mail', st: 'off', plan: true, v: 'proofpoint', note: 'PLANNED. Cloudflare Email Security scans inbound mail (MX/inline or Microsoft 365 API mode). The account is entitled (active on another domain); md2labs.com is not onboarded and Email Routing is off.' },
	{ id: 'casb', col: 'zt', label: 'CASB', pid: 'SaaS + cloud posture', cat: 'sase', glyph: 'cloud', st: 'off', plan: true, v: 'casbv', note: 'PLANNED. API-based CASB finds misconfigurations in SaaS and cloud accounts. No integrations on this account (API, 2026-11-01).' },

	{ id: 'rpost', col: 'cdn', label: 'Rules', sub: 'post-security', pid: '3 phases', cat: 'network', glyph: 'rules', st: 'off', v: 'akamaipm', vsub: 'redirects · header behaviors', note: '', rows: [
		{ label: 'Bulk Redirects', pid: 'http_request_redirect', st: 'off', note: 'Account root ruleset has 0 rules.', vlabel: 'redirect map' },
		{ label: 'Managed Transforms', pid: 'internal phase', st: 'off', note: 'No managed request headers enabled.', vlabel: 'client headers' },
		{ label: 'Request Header Transform', pid: 'http_request_late_transform', st: 'off', note: 'No rules.', vlabel: 'request header rewrite' },
	] },
	{ id: 'cache', col: 'cdn', label: 'Cache Rules · CDN', pid: 'http_request_cache_settings', cat: 'network', icon: 'cache', st: 'off', v: 'akamaicdn', note: 'No Cache Rules. Worker responses here are dynamic; default CDN cache behaviour applies to static assets.' },
	{ id: 'snippets', col: 'cdn', label: 'Snippets', pid: 'http_request_snippets', cat: 'compute', glyph: 'code', st: 'off', v: 'akamaiew', note: 'No snippets.' },
	{ id: 'cconn', col: 'cdn', label: 'Cloud Connector', pid: 'http_request_cloud_connector', cat: 'network', glyph: 'cloud', st: 'off', v: 'alb', note: 'No rules.' },
	{ id: 'lb', col: 'cdn', label: 'Load Balancing', pid: 'origin pools · steering', cat: 'network', glyph: 'cloud', st: 'off', plan: true, v: 'lbv', note: 'PLANNED for cfplat. The account has 8 existing origin pools (not ours, untouched) and no load balancer on md2labs.com. cfplat hostnames are Worker-served, so there is no origin pool to steer yet.' },
	{ id: 'argo', col: 'cdn', label: 'Argo · Aegis', pid: 'origin path', cat: 'network', glyph: 'cloud', st: 'na', cfg: true, v: 'akamaisr', note: 'CONFIG: Argo Smart Routing and Tiered Cache are on for md2labs.com (API, 2026-11-01). cfplat hostnames are answered by Workers with no origin fetch, so neither changes these requests (N/A here). Aegis dedicated egress IPs: not verified on this account.' },
];

/* ---------- client, data center, third-party (fixed positions) ---------- */
const FIXED_SPECS: BoxSpec[] = [
	{ id: 'turnstile', col: 'client', label: 'Turnstile', sub: 'siteverify', pid: 'siteverify', cat: 'security', icon: 'turnstile', st: 'on', v: 'recaptcha', top: 276, h: BOX_H, note: 'The widget runs in the browser; the Worker calls siteverify at checkout.' },
	{ id: 'cspc', col: 'client', label: 'Client-side|security', pid: 'CSP · in the browser', cat: 'security', glyph: 'shieldcode', st: 'on', v: 'jscrambler', top: 92, h: 66, note: 'Cloudflare client-side security, at the browser. Bank, Restaurant and Studio send an ENFORCED Content-Security-Policy on every HTML page (built with the app: self, Turnstile and fonts only; frame-ancestors none). The browser enforces it, so injected or unknown scripts cannot load or send data elsewhere. Lights when an HTML response carrying that policy reaches the Browser (the Worker reports it on response.sent). The Store pages carry no app CSP yet: there the box shows client-side security monitoring only (zone setting on, Cloudflare reporting endpoint, report-only on a sample of responses; 0 content security rules on the zone, CONFIG 2026-11-02). Enforcing allowlist rules from client-side security itself needs Client-Side Security Advanced; the zone IS entitled (page_shield.zone_advanced, API 2026-11-02) but no rule is configured yet. It never invents a script alert or a violation.' },
	{ id: 'zaraz', col: 'client', label: 'Zaraz', sub: 'consent', pid: 'tools + consent', cat: 'client', glyph: 'shieldcode', st: 'on', cfg: true, v: 'gtm', top: 184, h: BOX_H, note: 'CONFIG: Zaraz is on for md2labs.com with consent management enabled (API) and its loader /cdn-cgi/zaraz/s.js is served on store pages (zone analytics, 2026-11-01). It runs in the browser and at the edge, not in the Worker, so it is never OBSERVED here.' },
	{ id: 'browser', col: 'client', label: 'Browser', sub: 'your session', pid: '', cat: 'client', glyph: 'browser', st: 'on', v: null, top: 368, h: 64, note: 'Your browser. The glowing request starts and ends here.' },

	{ id: 'worker', col: 'compute', label: 'Workers', sub: 'store · bank · food · AI', pid: '', cat: 'compute', icon: 'workers', st: 'on', v: 'lambda', top: 112, h: 60, note: 'Runs after the request phases. Verifies the Access JWT, renders pages, calls D1/KV/R2/Queues/AI.' },
	{ id: 'workflow', col: 'compute', label: 'Workflows', sub: 'orders · bank · food', pid: '', cat: 'compute', icon: 'workflows', st: 'on', v: 'stepfn', top: 186, h: 60, note: 'Durable order fulfilment (kicked by the queue consumer), cfplat-restaurant-order (kitchen → ready for pickup → delivered, step.sleep between stages) and cfplat-bank-settlement: fraud review waits in step.waitForEvent for an employee decision, then settles and posts to the core ledger.' },
	{ id: 'containers', col: 'compute', label: 'Containers', sub: '4C · CLI + Tunnel', pid: '', cat: 'compute', icon: 'containers', st: 'on', v: 'ecs', top: 260, h: 60, note: 'cfplat-ztc. CfplatCli: managed image cloudflare/debian-trixie, lite, enableInternet:false, allow-listed exec only. Its single outbound host m2m.cfplat is intercepted by the Worker, and cfplat-zt brokers the service-token call, so the container never holds a secret. CfplatTunnel: cloudflared connector for cfplat-private. CfplatLedger (Phase 6): official postgres image + SHA-256-verified cloudflared, the Bank\'s private core ledger (basic, idle-stop 15 min, hard stop 40 min).' },
	{ id: 'emailsvc', col: 'compute', label: 'Email Service', sub: 'order mail · planned', pid: '', cat: 'compute', glyph: 'mail', st: 'off', plan: true, v: 'mailsend', top: 334, h: 60, note: 'PLANNED. Cloudflare Email Service (sending) would send synthetic order confirmations from the Worker. Not enabled on this account (sending API returned 404).' },
	{ id: 'agents', col: 'compute', label: 'Agents', sub: 'food · concierge', pid: '', cat: 'compute', icon: 'agents', st: 'on', v: 'agentrt', top: 482, h: 60, note: 'Build-out 7. Agents SDK FoodConcierge on cfplat-restaurant: one Durable Object (SQLite) per guest, picked by the Worker from the verified session (SHA-256 of the guest id). Hibernating WebSocket chat, durable state, and this.schedule() re-checks of the guest\'s order every 15 s. Read-only, app DLP + 8 questions per 10 min before AI Gateway (route AI_GW_Demo, Workers AI).' },
	{ id: 'logx', col: 'compute', label: 'Log Explorer', sub: 'zone datasets on', pid: '', cat: 'storage', icon: 'logs', st: 'on', cfg: true, v: 'splunk', top: 408, h: 60, note: 'CONFIG: Log Explorer datasets http_requests and dns_logs are enabled for md2labs.com (API, 2026-11-01): every request on this board is queryable with SQL in the dashboard. Shown here because it stores the logs; not called by the Worker.' },
	{ id: 'd1', col: 'storage', label: 'D1', sub: 'cfplat-core', pid: '', cat: 'storage', icon: 'd1', st: 'on', v: 'rds', top: 112, h: 60, note: 'Serverless SQL: products, carts, orders, audit, AI spend.' },
	{ id: 'kv', col: 'storage', label: 'KV', sub: 'cfplat-cache · 60s', pid: '', cat: 'storage', icon: 'kv', st: 'on', v: 'kvstore', top: 186, h: 60, note: 'Catalog read-through cache, key catalog:v1, 60 s TTL. Invalidated on stock changes. Eventually consistent: up to ~60 s elsewhere.' },
	{ id: 'r2', col: 'storage', label: 'R2', sub: 'cfplat-assets', pid: '', cat: 'storage', icon: 'r2', st: 'on', v: 's3', top: 260, h: 60, note: 'Product art objects (products/*.svg), read inside the page request. Zero egress fees.' },
	{ id: 'queue', col: 'storage', label: 'Queues', sub: 'store + food orders', pid: '', cat: 'storage', icon: 'queues', st: 'on', v: 'sqs', top: 334, h: 60, note: 'cfplat-events (store order events) and cfplat-restaurant-orders (mobile food orders). Each is consumed by the Worker that produced it, which starts the matching Workflow.' },
	{ id: 'images', col: 'storage', label: 'Images', sub: 'bank · check images', pid: '', cat: 'storage', icon: 'images', st: 'on', v: 'cloudinary', top: 408, h: 60, note: 'Images binding on cfplat-bank (Phase 6). A synthetic check drawn in the browser is uploaded as PNG; the Worker calls info() to reject non-raster or odd-sized files, then makes a ≤1200 px greyscale WebP archive copy and a 320 px thumbnail, stored in R2 bank/checks/. Caps (5 per customer, 40 per day account-wide) keep usage inside the free 5,000 unique transformations a month. Store product art stays SVG from R2 (Images does not rasterise SVG).' },
	{ id: 'k2', col: 'storage', label: 'K2', sub: 'food · order events', pid: '', cat: 'storage', glyph: 'stream', st: 'on', v: 'evstream', top: 552, h: 56, note: 'Build-out 7 (beta). Durable log cfplat_restaurant_events, 24 h retention. The Worker and the order Workflow produce one record per status change (type, order number, total, time; no names). Three subscriptions read the same log independently: kitchen-display, loyalty, analytics (cron every minute, HTTP consume + ack). Unlike Queues, every subscriber sees every record and can replay.' },
	{ id: 'hyperdrive', col: 'storage', label: 'Hyperdrive', sub: 'bank · core ledger', pid: '', cat: 'storage', icon: 'hyperdrive', st: 'on', v: 'dbproxy', top: 482, h: 60, note: 'Hyperdrive config cfplat-ledger on cfplat-bank (Phase 6). Worker → Hyperdrive (pooling + query cache) → Workers VPC service → Tunnel cfplat-ledger → cloudflared in the cfplat-ztc CfplatLedger container → Postgres on 127.0.0.1. No public address. Statement SELECTs may be cached (60 s); the reconciliation query uses now(), which Hyperdrive never caches. The core is ephemeral and re-synced from D1.' },
	{ id: 'gateway', col: 'ai', label: 'AI Gateway', sub: 'AI_GW_Demo · studio', pid: '', cat: 'ai', icon: 'aigateway', st: 'on', v: 'kong', chips: true, top: 112, h: 78, note: 'demo-lab-gateway: auth on, logs on, cache 300 s, rate limit 50/60 s. Dynamic route AI_GW_Demo first branches on metadata.app (Store, Bank, Restaurant → Workers AI), then on metadata.user for the Portal (bob → Anthropic; sarah → OpenAI; alex → Workers AI). The Studio calls @cf models directly through the same gateway (metadata app=Studio), including Llama Guard and the embedding model. Indicators: APP DLP lights when the Worker\'s synthetic-data DLP check passed before the call (red when it blocks, so the call never reaches the gateway); GUARD lights when the Studio\'s Llama Guard check ran through this gateway; ROUTE lights when the dynamic route picked the provider (the matching THIRD-PARTY box lights on the reply). AI Gateway Guardrails (Llama Guard on prompt + response; sex crimes, child exploitation, self-harm and sexual content BLOCK, prompt injection BLOCK on prompt + response, violent crimes / weapons / hate and the rest FLAG, owner-set 2026-11-03), a prompt screen that sends the user message alone through the gateway in parallel with the chat call; the reply is used only if the screen passes (Portal, Store, Bank, Restaurant), AI Gateway DLP (FLAG on request + response; secrets, ID numbers and financial data BLOCK on request) and Portal spend limits (Bob $5, Sarah $0.50, Portal $3 per 24 h; over budget → 429) ARE configured on demo-lab-gateway (CONFIG 2026-11-03); GUARD also lights when the gateway log reports guardrails evaluated the call. Route calls use the gateway compat endpoint through the binding (cacheable; a cache HIT runs no guardrail).' },
	{ id: 'workersai', col: 'ai', label: 'Workers AI', sub: 'LLM · @cf models', pid: '', cat: 'ai', icon: 'workersai', st: 'on', v: 'bedrock', top: 204, h: 60, note: 'Serverless inference on Cloudflare GPUs, reached through AI Gateway. Any @cf/* model lands here; the box shows the model that actually answered (from the provider response).' },
	{ id: 'vectorize', col: 'ai', label: 'Vectorize', sub: 'studio knowledge base', pid: '', cat: 'ai', icon: 'vectorize', st: 'on', v: 'pinecone', top: 278, h: 60, note: 'Phase 5 (cfplat-studio): index cfplat-studio-kb, 768 dims, cosine. A synthetic handbook in R2 (studio/kb/*.md) is chunked by heading, embedded with bge-base-en-v1.5 through AI Gateway and upserted; chunk text lives in D1 studio_chunks. RAG questions and the agent\'s search_knowledge_base tool query it (top 3 to 4). Writes are applied asynchronously, within seconds.' },
	{ id: 'browserrun', col: 'ai', label: 'Browser Run', sub: 'bank · statement PDFs', pid: '', cat: 'compute', icon: 'browserrun', st: 'on', v: 'headless', top: 352, h: 60, note: 'Wave 1. Browser binding on cfplat-bank: quickAction(\'pdf\') turns a statement the Worker builds from D1 into a PDF. Inline HTML only (never a URL, so the headless browser cannot open an Access-protected page), a default-src \'none\' CSP and every subresource type rejected. Capped at 5 per customer and 30 per day for the whole bank, reserved in D1 before the browser is called. Lit by browserrun.pdf.rendered (bytes, pages, browser ms from X-Browser-Ms-Used).' },
	{ id: 'artifacts', col: 'ai', label: 'Artifacts', sub: 'studio · agent outputs', pid: '', cat: 'storage', glyph: 'branch', st: 'on', v: 'gitrepo', top: 426, h: 60, note: 'Wave 1 (beta). Artifacts namespace cfplat-studio, repo cfplat-studio-outputs. Save to Artifacts commits the agent answer kept in D1 (never the browser copy), after app DLP, as outputs/<task>.md: isomorphic-git clones into memory, commits and pushes with a 5-minute write token that is revoked straight after. Saving the same task again is the next Git version of the same file; versions are read back with readFile(). Capped at 10 per person and 40 per day.' },
	{ id: 'sandbox', col: 'ai', label: 'Sandboxes', sub: 'studio · run_code', pid: '', cat: 'compute', icon: 'sandboxes', st: 'on', v: 'codeinterp', top: 500, h: 48, note: 'Wave 2. The Studio agent\u2019s run_code tool runs model-written JavaScript on a read-only synthetic menu/products snapshot, in a Dynamic Worker isolate (LOADER, globalOutbound null, 50 ms CPU) or a Linux microVM (cfplat-sandbox Container, managed image, internet off). Output is DLP-screened; 20 runs per person and per type per day.' },
	{ id: 'aisearch', col: 'ai', label: 'AI Search', sub: 'studio · managed RAG', pid: '', cat: 'ai', icon: 'aisearch', st: 'on', v: 'managedrag', top: 562, h: 50, note: 'Wave 2. Instance cfplat-studio-handbook (built-in storage) holds the same synthetic handbook as the DIY Vectorize index; the Studio asks it for hybrid (vector + keyword) retrieval and generates with the same Llama model through AI Gateway. 20 questions per day.' },
	{ id: 'basin', col: 'compute', label: 'Basin', sub: 'journey · lake', pid: '', cat: 'storage', icon: 'basin', st: 'on', v: 'lakehouse', top: 558, h: 54, note: 'Wave 1. Every event on this board is also sent (allow-listed operational fields only: hop, event, app, timing, blocked, status, colo, Ray ID) to the Basin Pipelines stream cfplat_journey_events, which writes the Iceberg table journey.events in R2 bucket cfplat-lake (Basin Catalog). /lake runs two fixed Basin SQL queries over it, cached 10 min, at most 12 refreshes a day. DELAYED-ANALYTICS: the lake trails the live board by the sink flush interval.' },
	{ id: 'onprem', col: 'ext', label: 'Corporate DC', sub: 'on-prem · DNS grid', pid: '', cat: 'ext', glyph: 'server', st: 'on', v: 'infoblox', sprawlOnly: true, top: 84, h: 56, note: 'Multi-vendor view only: on-prem DNS appliances live in the corporate data center, so every lookup travels there and back.' },
	{ id: 'anthropic', col: 'ext', label: 'Anthropic', sub: 'claude-sonnet-5', pid: '', cat: 'ext', glyph: 'model', st: 'on', v: null, top: 170, h: 60, note: 'Third-party provider, called by AI Gateway (outside the Cloudflare data center).' },
	{ id: 'aiother', col: 'ext', label: 'Other LLM', sub: 'any other provider', pid: '', cat: 'ext', glyph: 'model', st: 'on', v: null, top: 330, h: 60, note: 'Any AI Gateway provider other than Workers AI, Anthropic or OpenAI (for example Google AI Studio, Mistral or Groq). Lit only when the provider response names such a provider, or when the provider is not reported, which the box says honestly. No other provider is configured on the dynamic route today.' },
	{ id: 'openai', col: 'ext', label: 'OpenAI', sub: 'gpt-4o-mini', pid: '', cat: 'ext', glyph: 'model', st: 'on', v: null, top: 250, h: 60, note: 'Third-party provider, called by AI Gateway (outside the Cloudflare data center).' },
];

/* ---------- response row (right → left, back to the Browser) ---------- */
const RESP_SPECS: BoxSpec[] = [
	{ id: 'errors', col: 'resp', label: 'Custom|Errors', pid: 'http_custom_errors', cat: 'network', glyph: 'rules', st: 'off', v: 'akamaipm', vsub: 'error responses', note: 'No rules.' },
	{ id: 'mtresp', col: 'resp', label: 'Managed|Transforms', pid: 'internal phase', cat: 'network', glyph: 'rules', st: 'off', v: 'akamaipm', vsub: 'response headers', note: 'No managed response headers enabled.' },
	{ id: 'rhtr', col: 'resp', label: 'Response Header|Transform', pid: 'http_response_headers_transform', cat: 'network', glyph: 'rules', st: 'na', v: 'akamaipm', vsub: 'response header rewrite', note: '2 honeypot rules, both scoped to garrett.md2labs.com. Not applicable to cfplat hosts.' },
	{ id: 'rlresp', col: 'resp', label: 'Rate limiting|(response)', pid: 'http_ratelimit', cat: 'security', icon: 'ratelimit', st: 'na', v: 'akamaiaap', vsub: 'status-code rate policy', note: 'The 404-counting rule uses response data but excludes cfplat hosts.' },
	{ id: 'compress', col: 'resp', label: 'Compression', pid: 'http_response_compression', cat: 'network', glyph: 'compress', st: 'def', v: 'akamaicdn', vsub: 'edge compression', note: 'No Compression Rules; default compression applies (Brotli zone setting off).' },
	{ id: 'wafresp', col: 'resp', label: 'WAF|response rules', pid: 'http_response_firewall_custom §', cat: 'security', icon: 'waf', st: 'on', v: 'gap_wafresp', note: 'Full transaction detection (GA 2026-10-21, after php2shell CVE-2026-109618/109619). The managed "Cloudflare Managed Response Firewall Default" ruleset is present on md2labs.com and runs on every request by default: it correlates the request with the response and can replace a matching response with a 403 WAF block page before it leaves Cloudflare. No custom response rules on this zone. § Position inferred: the official phases list does not show this phase yet; shown before Sensitive Data Detection, mirroring custom-before-managed on the request side. Matches appear in Security Events; this board never invents one.' },
	{ id: 'sdd', col: 'resp', label: 'Sensitive Data|Detection', pid: 'http_response_firewall_managed', cat: 'security', icon: 'dlp', st: 'on', v: 'gap_sdd', note: 'Cloudflare Sensitive Data Detection executes on every response (expression true). Any match would appear in Security Events; this board never invents one.' },
	{ id: 'csp', col: 'resp', label: 'Client-side|monitoring', pid: 'CSP report-only · not a phase', cat: 'security', glyph: 'shieldcode', st: 'on', v: 'jscrambler', vsub: 'agent tag in page', note: 'Client-side security (formerly Page Shield) is enabled. On a sample of HTML responses Cloudflare adds a Content-Security-Policy-Report-Only header so browsers report loaded scripts to csp-reporting.cloudflare.com. It never blocks here. Not a ruleset phase.' },
	{ id: 'logcf', col: 'resp', label: 'Logpush|custom fields', pid: 'http_log_custom_fields', cat: 'network', icon: 'logs', st: 'off', v: 'splunk', note: 'No Logpush custom fields configured. Final response phase: the log record is written as the response leaves.' },
];

function colOf(id: string): JCol {
	const c = COLS.find((x) => x.id === id);
	if (!c) {
		throw new Error(`unknown column ${id}`);
	}
	return c;
}

function buildBoxes(): JBox[] {
	const out: JBox[] = [];
	const stack: Record<string, number> = {};
	for (const s of EDGE_SPECS) {
		const c = colOf(s.col);
		const h = s.rows ? groupH(s.rows.length) : BOX_H;
		const top = stack[s.col] ?? TOP0;
		stack[s.col] = top + h + GAP;
		const st: St = s.rows ? (s.rows.some((r) => r.st === 'on') ? 'on' : s.rows.some((r) => r.st === 'def') ? 'def' : 'off') : s.st;
		out.push({ ...s, st, x: c.x, w: c.w, top, h });
	}
	for (const s of FIXED_SPECS) {
		const c = colOf(s.col);
		out.push({ ...s, x: c.x, w: c.w, top: s.top ?? TOP0, h: s.h ?? BOX_H });
	}
	const rw = 160;
	const rg = 12;
	let right = COLS.find((c) => c.id === 'ai')!.x + COLS.find((c) => c.id === 'ai')!.w;
	for (const s of RESP_SPECS) {
		out.push({ ...s, x: right - rw, w: rw, top: VIEW.respTop, h: VIEW.respH, resp: true });
		right -= rw + rg;
	}
	return out;
}

export const BOXES: JBox[] = buildBoxes();
export const BOX: Record<string, JBox> = Object.fromEntries(BOXES.map((b) => [b.id, b]));

/**
 * Request path in official execution order (Phase 4 placeholders are not in the path yet).
 * - ddos4 first: network-layer phases apply to every packet received on Cloudflare, including the DNS query itself.
 * - precursor is NOT on the path: it is client-side JavaScript whose signals feed Bot Management (it lights beside `bots`).
 * - access follows the bot phase directly (phases list: http_request_sbfm → Access application check → Bulk Redirects).
 */
export const REQ_PHASES = ['browser', 'ddos4', 'dns', 'tls', 'rpre', 'wroom', 'apidet', 'leaked', 'rcfg', 'ddos7', 'wafc', 'apimit', 'wafm', 'bots', 'aicrawl', 'access', 'rpost', 'cache', 'snippets', 'cconn', 'worker'];
/** Off-path signal sources that light beside a path box (they feed it; the request does not pass through them). */
export const SIGNALS: Record<string, string> = { bots: 'precursor' };
/** Every response phase box, right → left back to the Browser, in official order. */
export const RESP_PHASES = ['worker', 'errors', 'mtresp', 'rhtr', 'rlresp', 'compress', 'wafresp', 'sdd', 'csp', 'logcf', 'browser'];
/**
 * 'def' boxes whose default does nothing for these hosts. API Shield mitigation: no schema / sequence rule is configured
 * ("no mitigation verified … pass-through"), so the request is not routed through it.
 */
export const PASS_THROUGH = ['apimit'];
/**
 * A phase box is on the live path only when it legitimately acts on cfplat requests: st 'on' (configured), 'always'
 * (always-on protection) or 'def' (a zone default that applies, e.g. URL normalization, compression). 'off' (nothing
 * configured) and 'na' (rules exist but exclude cfplat hosts) boxes stay on the board, keep their order badge, and are
 * skipped by the packet. Turning a feature on (st 'on') puts it back on the path automatically.
 */
export function onPath(id: string): boolean {
	if (id === 'browser' || id === 'worker') {
		return true;
	}
	const b = BOX[id];
	return !!b && (b.st === 'on' || b.st === 'always' || b.st === 'def') && !PASS_THROUGH.includes(id);
}
/** The request path the packet actually travels (official order, unused phases removed). */
export const REQ_PATH = REQ_PHASES.filter(onPath);
/** The response path the packet actually travels, right → left back to the Browser. */
export const RESP_PATH = RESP_PHASES.filter(onPath);
/** Phase boxes shown on the board but not travelled (off, not applicable, or pass-through). */
export const SKIPPED = [...REQ_PHASES, ...RESP_PHASES].filter((id) => !onPath(id));
/** Data-center nodes the demo actually uses (Phase 4 / config-only excluded). */
export const DC_USED = ['worker', 'workflow', 'd1', 'kv', 'r2', 'queue', 'gateway', 'workersai'];

/** 1-based official execution-order badge per phase box (request phases first, then response phases), including skipped boxes. */
export const ORDER: Record<string, number> = (() => {
	const o: Record<string, number> = {};
	let n = 0;
	for (const id of REQ_PHASES.slice(1, -1)) {
		o[id] = ++n;
	}
	for (const id of RESP_PHASES.slice(1, -1)) {
		o[id] = ++n;
	}
	return o;
})();

/* ---------- honest per-box check rows (CONFIG) ---------- */
export type Dir = 'req' | 'resp';
export const tagText = (st: St): string => (st === 'on' ? 'APPLIES' : st === 'always' ? 'ALWAYS ON' : st === 'def' ? 'DEFAULT' : st === 'na' ? 'N/A HERE' : 'OFF');

/**
 * Result wording for a phase the packet passed. Request phases: the request reached the Worker, so every
 * request phase let it through (that is the basis). Response phases: the Worker cannot see the outcome,
 * so we only say the phase is evaluated per config.
 */
export function phaseCheck(st: St, dir: Dir): { state: string; result: string; basis: string } {
	if (st === 'off') {
		return { state: 'OFF', result: 'skipped · no rules', basis: 'config snapshot' };
	}
	if (st === 'na') {
		return { state: 'N/A HERE', result: 'skipped · not in scope for cfplat hosts', basis: 'config snapshot' };
	}
	if (dir === 'req') {
		return { state: tagText(st), result: 'passed', basis: 'request reached the Worker' };
	}
	return { state: tagText(st), result: 'evaluated · outcome not visible to the Worker', basis: 'config snapshot' };
}

/** Every check row for one box (one per phase row for grouped boxes). */
export function checkRows(id: string, dir: Dir): Array<{ phase: string; pid: string; state: string; result: string; basis: string }> {
	const b = BOX[id];
	if (!b) {
		return [];
	}
	const rows = b.rows ? b.rows.map((r) => ({ label: r.label, pid: r.pid, st: r.st })) : [{ label: b.label.replace('|', ' '), pid: b.pid, st: b.st }];
	return rows.map((r) => ({ phase: r.label, pid: r.pid, ...phaseCheck(r.st, dir) }));
}

/* ---------- reference enterprise profile (anonymized) ----------
 * One real enterprise's current and prior vendors, mapped onto the same boxes. Names only, from a vendor list the SE
 * supplied. No company, project, person, partner, domain, ASN or IP is stored anywhere. Vendors outside that list were
 * not used; where the list has no product for a check, the box shows an honest gap (no vendor, counted as zero). */
export const REF_LABEL = 'Reference enterprise';
export const REF_MAP: Record<string, string> = {
	dns: 'refdns', ddos4: 'refshield', tls: 'refcf', spectrum: 'refnlb', wan: 'refwan',
	rpre: 'refcffn', wroom: 'gap_wroom', apidet: 'gap_api', leaked: 'refhibp', rcfg: 'refcfbeh',
	ddos7: 'refawswaf', wafc: 'refawswafc', apimit: 'gap_api', wafm: 'refawswafm', bots: 'refbotctl', aicrawl: 'gap_aicrawl', precursor: 'gap_precursor',
	access: 'refsonic', gateway4: 'refforti', dlp4: 'gap_dlp', warp4: 'refforticlient', tunnel4: 'refcseconn', emailsec: 'refdefender', casb: 'refwiz',
	rpost: 'refcffn', cache: 'refcdn', snippets: 'reflambdaedge', cconn: 'refalb', lb: 'refalb', argo: 'gap_argo',
	zaraz: 'refonetrust', turnstile: 'refcaptcha', cspc: 'gap_csp',
	worker: 'refeks', workflow: 'stepfn', containers: 'refk8s', emailsvc: 'refemail', logx: 'refsplunk',
	d1: 'refpscale', kv: 'kvstore', r2: 's3', queue: 'sqs', images: 'refimages', hyperdrive: 'gap_pool', agents: 'gap_agents', k2: 'gap_stream',
	browserrun: 'gap_headless', artifacts: 'gap_artifacts', basin: 'refdatabricks', sandbox: 'gap_sandbox', aisearch: 'gap_aisearch',
	gateway: 'gap_llm', workersai: 'refvertex', vectorize: 'refvsearch', onprem: 'refinfoblox',
	errors: 'refcffn', mtresp: 'refcffn', rhtr: 'refcffn', rlresp: 'refawswaf', compress: 'refcdn', wafresp: 'gap_wafresp', sdd: 'gap_sdd', csp: 'gap_csp', logcf: 'refsplunk',
};
/** Box sub-labels that only make sense in the reference profile (others fall back to the vendor's own sub). */
export const REF_VSUB: Record<string, string> = {
	errors: 'viewer-response errors', mtresp: 'response headers', rhtr: 'response header code', compress: 'edge compression',
	apimit: 'schema / sequence enforcement', rpost: 'redirect maps · headers', logx: 'search + dashboards', cconn: 'listener rules',
};
/** Why each reference mapping was chosen (shown in tooltips). Status words: confirmed, prior, inferred, gap. */
export const REF_WHY: Record<string, string> = {
	dns: 'confirmed: public DNS on a carrier, hidden primary on an on-prem grid, subdomains delegated to cloud accounts',
	tls: 'confirmed: commercial CA for certificates; CDN terminates TLS', cache: 'confirmed: cloud CDN + object storage for app assets',
	wafc: 'inferred: the cloud WAF on the CDN is the current WAF; an earlier WAF was replaced ("blocked legit traffic") and is not in the flow', wafm: 'inferred: same cloud WAF, managed rule groups', wafresp: 'gap: the cloud WAF inspects requests only', bots: 'inferred: cloud WAF bot rules are the in-profile option',
	access: 'confirmed: current ZTNA/VPN with heavy RDP use, plus enterprise SSO (SSO stays with Cloudflare Access)',
	gateway4: 'confirmed: firewall at every site; no named web proxy (open question)', warp4: 'confirmed: two device agents today',
	wan: 'confirmed: site IPsec VPNs end on the firewall vendor', emailsec: 'inferred: mail goes straight to the suite, no third-party gateway',
	casb: 'confirmed: cloud posture tool; overlaps CASB only partly', zaraz: 'confirmed: consent platform in use',
	worker: 'confirmed: Kubernetes + Envoy on the cloud provider; front ends on a hosting platform', d1: 'confirmed: database in POC (Hyperdrive discussed)',
	workersai: 'confirmed: the mandated enterprise AI platform', gateway: 'gap: an LLM gateway was requested; none in place',
	leaked: 'confirmed: breach-alert domain monitoring; it is out-of-band, not a per-login check', emailsvc: 'confirmed: several transactional senders',
	logcf: 'confirmed: security logs, monitoring, and a separate data pipeline', logx: 'confirmed: same log tools as the response row',
	spectrum: 'gap today: an L4/MQTT edge was asked about; cloud NLB is the in-profile stand-in', images: 'confirmed: CDN + object storage serve image variants',
	argo: 'gap: no path-optimisation product in the profile', hyperdrive: 'gap: no pooling layer in the profile',
	agents: 'gap: no stateful agent runtime in the profile', k2: 'gap: no replayable event stream in the profile',
	browserrun: 'gap: no headless browser service in the profile', artifacts: 'gap: no versioned artifact repo in the profile',
	sandbox: 'gap: no sandbox for model-written code in the profile', aisearch: 'gap: no managed RAG or search service in the profile',
	basin: 'inferred: the separate data pipeline (Vector into Databricks) is the in-profile lakehouse for event analytics',
};

/* ---------- sprawl math (illustrative, derived only from the mapping above) ---------- */
/** Vendor for a box under a profile. The reference profile overrides the generic mapping box by box. */
export function vendorKey(id: string, profile: Profile = 'aws'): string | null {
	const b = BOX[id];
	if (!b) {
		return null;
	}
	if (profile === 'ref' && REF_MAP[id] !== undefined) {
		return REF_MAP[id];
	}
	return b.v;
}
const vend = (id: string, profile: Profile = 'aws'): Vendor | null => {
	const k = vendorKey(id, profile);
	return k ? VENDORS[k] || null : null;
};
const cloudOf = (p: Profile): Cloud => (p === 'ref' ? 'aws' : p);
const INLINE: VMode[] = ['inline', 'dc', 'onprem'];

/** Edges (a>b on the request/response paths) where traffic leaves one provider's network for another's. */
export function crossings(profile: Profile = 'aws'): string[] {
	const out: string[] = [];
	for (const path of [REQ_PATH, RESP_PATH]) {
		let lastNet: string | null = null;
		for (let i = 0; i < path.length; i++) {
			const id = path[i];
			const v = vend(id, profile);
			if (!v || !INLINE.includes(v.mode)) {
				continue;
			}
			if (id === 'dns') {
				continue; // the on-prem DNS lookup is its own round trip (counted separately)
			}
			if (lastNet !== null && v.net !== lastNet) {
				out.push(`${path[i - 1]}>${id}`);
			}
			lastNet = v.net;
		}
	}
	return out;
}

export interface Score {
	vendors: number;
	consoles: number;
	logPipelines: number;
	tlsTerminations: number;
	crossings: number;
}

/** Boxes that count toward sprawl: the live request/response path, the data-center nodes the demo uses, Turnstile. */
export const SCORED = (): string[] => [...new Set([...REQ_PATH, ...RESP_PATH, ...DC_USED, 'turnstile', ...Object.values(SIGNALS)])];

export function sprawlScore(profile: Profile): Score {
	const cloud = cloudOf(profile);
	const orgs = new Set<string>();
	const consoles = new Set<string>();
	const logs = new Set<string>();
	for (const id of SCORED()) {
		const v = vend(id, profile);
		if (!v) {
			continue;
		}
		pick(v.orgs, cloud).forEach((o) => orgs.add(o));
		pick(v.consoles, cloud).forEach((o) => consoles.add(o));
		pick(v.logs, cloud).forEach((o) => logs.add(o));
	}
	// One TLS termination per run of hops on the same provider network, at the first hop there that terminates TLS.
	let tlsT = 0;
	let lastNet: string | null = null;
	let counted = false;
	for (const id of REQ_PATH) {
		const v = vend(id, profile);
		if (!v || !INLINE.includes(v.mode) || id === 'dns') {
			continue;
		}
		if (v.net !== lastNet) {
			lastNet = v.net;
			counted = false;
		}
		if (v.tls && !counted) {
			tlsT++;
			counted = true;
		}
	}
	return { vendors: orgs.size, consoles: consoles.size, logPipelines: logs.size, tlsTerminations: tlsT, crossings: crossings(profile).length + 1 /* DNS round trip */ };
}

/** Checks on the scored path with no vendor in the profile (Cloudflare-only capability for that customer). */
export function gaps(profile: Profile): string[] {
	return SCORED().filter((id) => vend(id, profile)?.mode === 'gap');
}

/** Cloudflare platform: one vendor, one dashboard, one log platform (Log Explorer is on; no Logpush job is configured on this account), one TLS termination, no provider crossings. */
export const CF_SCORE: Score = { vendors: 1, consoles: 1, logPipelines: 1, tlsTerminations: 1, crossings: 0 };

export const DISCLAIMER =
	'Illustrative mapping of each Cloudflare check to a real point product, in Cloudflare execution order; real deployments chain differently. Added hops and latency are illustrative, not a measurement of any vendor. Names are trademarks of their respective owners; no affiliation with or endorsement by the vendors shown.';

export const REF_NOTE =
	'Reference enterprise profile: an anonymized composite of one enterprise\'s current and prior vendors, names only. "No vendor in profile" marks checks nothing in that stack performs; gaps count as zero. Counted in Cloudflare execution order; illustrative, not a measurement.';

/** Everything the client needs, as one JSON-serialisable object. */
export function clientModel() {
	return {
		view: VIEW,
		cols: COLS,
		boxes: BOXES,
		vendors: VENDORS,
		req: REQ_PATH,
		resp: RESP_PATH,
		skipped: SKIPPED,
		signals: SIGNALS,
		order: ORDER,
		cross: crossings(),
		score: { cf: CF_SCORE, aws: sprawlScore('aws'), gcp: sprawlScore('gcp'), ref: sprawlScore('ref') },
		ref: { label: REF_LABEL, map: REF_MAP, vsub: REF_VSUB, why: REF_WHY, cross: crossings('ref'), gaps: gaps('ref'), note: REF_NOTE },
		checks: {
			req: { on: phaseCheck('on', 'req'), always: phaseCheck('always', 'req'), def: phaseCheck('def', 'req'), off: phaseCheck('off', 'req'), na: phaseCheck('na', 'req') },
			resp: { on: phaseCheck('on', 'resp'), always: phaseCheck('always', 'resp'), def: phaseCheck('def', 'resp'), off: phaseCheck('off', 'resp'), na: phaseCheck('na', 'resp') },
		},
		disclaimer: DISCLAIMER,
	};
}
