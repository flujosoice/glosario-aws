# Catálogo de ejemplos de mitigación

Fragmentos referenciales que el informe de certificación muestra junto a cada hallazgo abierto,
bajo el título «Ejemplo de mitigación / Código referencial». Se revisan como un documento.

Reglas de este catálogo:

- Cada sección `## ID` corresponde a un control del motor. Se admiten varios separados por comas.
- Cada bloque de código indica `lenguaje` y `rol`: `antes` (patrón que se corrige) o `despues` (patrón esperado).
- Los fragmentos son ilustrativos y no se ejecutan. Se adaptan a los nombres reales del proyecto.
- Nunca incluyen secretos reales: se usan marcadores como `<valor-en-claro>`.
- No usar marcadores con llaves dobles: la plantilla los reemplazaría al copiar este archivo.
- El catálogo no cambia el dictamen: solo orienta la corrección.

## INFRA1
```yaml despues
AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31
Resources:
  ApiFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: app.handler
      Runtime: python3.12
      CodeUri: src/
```

## INFRA2
```yaml despues
Resources:
  PedidosFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: app.handler
      Runtime: python3.12
      MemorySize: 512
      Timeout: 30
```

## INFRA3
```yaml despues
Resources:
  ColaDLQ:
    Type: AWS::SQS::Queue
  Cola:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 180   # >= 6 x Timeout de la Lambda (30)
      RedrivePolicy:
        deadLetterTargetArn: !GetAtt ColaDLQ.Arn
        maxReceiveCount: 5
  Worker:
    Type: AWS::Serverless::Function
    Properties:
      Timeout: 30
      Events:
        Mensajes:
          Type: SQS
          Properties:
            Queue: !GetAtt Cola.Arn
            FunctionResponseTypes: [ReportBatchItemFailures]
```

## INFRA4, R4
```yaml antes
Policies:
  - Statement:
      - Effect: Allow
        Action: '*'
        Resource: '*'
```
```yaml despues
Policies:
  - Statement:
      - Effect: Allow
        Action:
          - dynamodb:GetItem
          - dynamodb:PutItem
        Resource: !GetAtt TablaPedidos.Arn
```

## INFRA5, DEVOPS2
```toml despues
version = 0.1

[qa.deploy.parameters]
stack_name = "mi-app-qa"
parameter_overrides = "Ambiente=qa"

[prod.deploy.parameters]
stack_name = "mi-app-prod"
parameter_overrides = "Ambiente=prod"
```
```bash despues
sam deploy --config-env qa
```

## INFRA6
```yaml antes
Environment:
  Variables:
    DB_PASSWORD: <valor-en-claro>
```
```yaml despues
Resources:
  DbSecret:
    Type: AWS::SecretsManager::Secret
    Properties:
      GenerateSecretString:
        SecretStringTemplate: '{"username":"app"}'
        GenerateStringKey: password
  AppFunction:
    Type: AWS::Serverless::Function
    Properties:
      Environment:
        Variables:
          DB_SECRET_ARN: !Ref DbSecret
      Policies:
        - AWSSecretsManagerGetSecretValuePolicy:
            SecretArn: !Ref DbSecret
```

## COD1
```python despues
# application/ports/pedidos.py
from typing import Protocol

class RepositorioPedidos(Protocol):
    def guardar(self, pedido: dict) -> None: ...

# adapters/dynamo_pedidos.py
import boto3

class DynamoPedidos:
    def __init__(self, tabla: str):
        self._tabla = boto3.resource("dynamodb").Table(tabla)

    def guardar(self, pedido: dict) -> None:
        self._tabla.put_item(Item=pedido)
```

## COD6
```bash despues
pytest --cov=src --cov-fail-under=80
```
```javascript despues
// vitest.config.js
export default {
  test: { coverage: { thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 } } }
}
```

## R1
```python antes
DB_PASSWORD = "<valor-en-claro>"
```
```python despues
import json
import os
import boto3

respuesta = boto3.client("secretsmanager").get_secret_value(SecretId=os.environ["DB_SECRET_ARN"])
credenciales = json.loads(respuesta["SecretString"])
```

## R2
```python antes
cursor.execute("SELECT * FROM articulos WHERE codigo = '" + codigo + "'")
```
```python despues
cursor.execute("SELECT * FROM articulos WHERE codigo = %s", (codigo,))
```

## R3
```yaml antes
PedidosGetMethod:
  Type: AWS::ApiGateway::Method
  Properties:
    HttpMethod: GET
    AuthorizationType: NONE
```
```yaml despues
Resources:
  Api:
    Type: AWS::Serverless::Api
    Properties:
      StageName: !Ref Ambiente
      Auth:
        DefaultAuthorizer: CognitoAuth
        Authorizers:
          CognitoAuth:
            UserPoolArn: !GetAtt UserPool.Arn
```

## R5, DEVOPS1
```yaml despues
include:
  - template: Security/SAST.gitlab-ci.yml
  - template: Security/Dependency-Scanning.gitlab-ci.yml
  - template: Security/Secret-Detection.gitlab-ci.yml
```

## R6
```yaml despues
Resources:
  Api:
    Type: AWS::Serverless::Api
    Properties:
      StageName: !Ref Ambiente
      Cors:
        AllowOrigin: "'https://app.ejemplo.com'"
        AllowHeaders: "'Content-Type,Authorization'"
        AllowMethods: "'GET,POST,OPTIONS'"
```
```yaml despues
customHeaders:
  - pattern: '**'
    headers:
      - key: Strict-Transport-Security
        value: max-age=31536000; includeSubDomains
      - key: X-Content-Type-Options
        value: nosniff
```

## R7
```python antes
logger.info("login ok usuario=%s clave=%s", correo, clave)
```
```python despues
logger.info("login ok usuario_id=%s", usuario_id)
```

## C4, C4b
```python antes
respuesta.set_cookie("sid", valor)
```
```python despues
respuesta.set_cookie("sid", valor, httponly=True, secure=True, samesite="Strict", max_age=3600, path="/")
```

## C5
```javascript antes
localStorage.setItem("sesion", respuesta.token)
```
```javascript despues
await fetch("/api/login", { method: "POST", credentials: "include", body })
```

## C6
```html antes
<script src="https://cdn.ejemplo.com/lib.min.js"></script>
```
```html despues
<script src="https://cdn.ejemplo.com/lib.min.js"
        integrity="sha384-<hash-calculado>"
        crossorigin="anonymous"></script>
```
```bash despues
openssl dgst -sha384 -binary lib.min.js | openssl base64 -A
```

## C7, C7b
```text antes
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'
```
```text despues
Content-Security-Policy: default-src 'self'; script-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
```

## C9
```javascript antes
contenedor.innerHTML = datosDeUsuario
```
```javascript despues
contenedor.textContent = datosDeUsuario
```

## C12
```python antes
claims = jwt.decode(token, options={"verify_signature": False})
```
```python despues
claims = jwt.decode(
    token,
    clave_publica,
    algorithms=["RS256"],
    audience="mi-api",
    issuer="https://idp.ejemplo.com",
    options={"require": ["exp", "aud", "iss"]},
)
```

## C13
```javascript despues
window.parent.postMessage(datos, "https://app.ejemplo.com")

window.addEventListener("message", (evento) => {
  if (evento.origin !== "https://app.ejemplo.com") return
  procesar(evento.data)
})
```
```html despues
<iframe src="https://tercero.ejemplo.com" sandbox="allow-scripts"></iframe>
```

## C14
```text despues
.env
*.map
```
```javascript despues
// vite.config.js
export default { build: { sourcemap: false } }
```

## P1
```yaml despues
Resources:
  WebAcl:
    Type: AWS::WAFv2::WebACL
    Properties:
      Scope: REGIONAL
      DefaultAction: { Allow: {} }
      VisibilityConfig: { SampledRequestsEnabled: true, CloudWatchMetricsEnabled: true, MetricName: webacl }
      Rules:
        - Name: ReglasComunesOwasp
          Priority: 1
          OverrideAction: { None: {} }
          Statement:
            ManagedRuleGroupStatement: { VendorName: AWS, Name: AWSManagedRulesCommonRuleSet }
          VisibilityConfig: { SampledRequestsEnabled: true, CloudWatchMetricsEnabled: true, MetricName: owasp }
        - Name: LimiteDeFrecuencia
          Priority: 2
          Action: { Block: {} }
          Statement:
            RateBasedStatement: { Limit: 1000, AggregateKeyType: IP }
          VisibilityConfig: { SampledRequestsEnabled: true, CloudWatchMetricsEnabled: true, MetricName: frecuencia }
  WebAclAsociacion:
    Type: AWS::WAFv2::WebACLAssociation
    Properties:
      ResourceArn: !Sub arn:aws:apigateway:${AWS::Region}::/restapis/${Api}/stages/${Ambiente}
      WebACLArn: !GetAtt WebAcl.Arn
```

## P2
```python antes
respuesta.set_cookie("sid", valor, secure=False)
```
```python despues
respuesta.set_cookie("sid", valor, httponly=True, secure=True, samesite="Strict")
```
```yaml despues
Resources:
  Api:
    Type: AWS::Serverless::Api
    Properties:
      StageName: !Ref Ambiente
      Domain:
        DomainName: app.ejemplo.com
        CertificateArn: !Ref Certificado
        SecurityPolicy: TLS_1_2
```

## P2b
```text despues
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
```

## P3
```javascript antes
app.use(cors({ origin: true, credentials: true }))
```
```javascript despues
app.use(cors({ origin: ["https://app.ejemplo.com"], credentials: true }))
```

## P4
```yaml despues
Resources:
  UserPool:
    Type: AWS::Cognito::UserPool
    Properties:
      MfaConfiguration: 'ON'
      EnabledMfas: [SOFTWARE_TOKEN_MFA]
      Policies:
        PasswordPolicy:
          MinimumLength: 12
```

## DEVOPS3
```python despues
def salud(event, context):
    return {"statusCode": 200, "body": '{"status": "ok"}'}
```

## DEP1
```json antes
{ "dependencies": { "react": "^18.3.1", "axios": "~1.7.2" } }
```
```text antes
# requirements.txt
boto3>=1.35
```
```json despues
{ "dependencies": { "react": "18.3.1", "axios": "1.7.2" } }
```
```text despues
# requirements.txt
boto3==1.35.0
```
