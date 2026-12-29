// OhAuth의 실제 AppModule을 전용 임시 디렉터리와 루프백 주소에서만 실행한다.
// 일반 main.js는 모든 네트워크 인터페이스에서 수신하기 때문에 여기서는 따로 바인딩한다.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { basename } from 'node:path'

assert.equal(process.env.NODE_ENV, 'test')
assert.match(basename(process.cwd()), /^loop-island-auth-/)
assert.match(process.env.DATABASE_URL ?? '', /^postgres:\/\/loop_fixture:[\w-]+@127\.0\.0\.1:\d+\/postgres$/)
assert.equal(process.env.ISSUER_URL, 'http://127.0.0.1:' + process.env.PORT)
const fromAuth = createRequire(new URL('../../auth-api-nest/package.json', import.meta.url))
const { NestFactory } = fromAuth('@nestjs/core')
const { ValidationPipe } = fromAuth('@nestjs/common')
const cookieParser = fromAuth('cookie-parser')
const { AppModule } = fromAuth('./dist/app.module.js')
const { AppConfigService } = fromAuth('./dist/config/app-config.service.js')

const app = await NestFactory.create(AppModule)
const config = app.get(AppConfigService)
app.use(cookieParser(config.cookieSecret))
app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }))
app.enableCors({ origin: config.corsOrigins, credentials: true })
await app.listen(config.port, '127.0.0.1')
