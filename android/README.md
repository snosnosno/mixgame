# 딜러 마스터 안드로이드 앱

https://dealermaster.site 를 전체 화면으로 띄우는 앱입니다(Trusted Web Activity). 결정과 까닭은 `plan/adr/0014-google-play-app.md`. 사이트만 바뀌었으면 이 앱은 다시 올리지 않습니다.

## 빌드
JDK 17 이상과 Android SDK 36이 필요합니다. SDK 위치는 `local.properties`의 `sdk.dir`이나 `ANDROID_HOME`으로 알려 줍니다.

```bash
cd android
DM_KEYSTORE_PROPERTIES=/경로/keystore.properties ./gradlew bundleRelease assembleRelease lintRelease
```
- 스토어에 올리는 파일: `app/build/outputs/bundle/release/app-release.aab`
- 휴대폰에 바로 설치하는 파일: `app/build/outputs/apk/release/app-release.apk`

`keystore.properties`에는 `storeFile`(이 파일 기준 경로), `storePassword`, `keyAlias`, `keyPassword`를 적습니다. 키 파일과 비밀번호는 저장소에 넣지 않습니다. 업로드 키를 잃으면 Play Console에서 재설정을 신청합니다.

## 새 버전 올리기
`app/build.gradle`의 `versionCode`를 1 올리고 `versionName`을 고친 뒤 빌드합니다. 같은 `versionCode`는 올라가지 않습니다.

## 서명 지문
사이트의 `web/public/.well-known/assetlinks.json`에 앱을 서명한 키의 SHA-256이 있어야 주소창이 사라지고 구글 결제가 됩니다. Play에서 설치한 앱은 구글이 다시 서명하므로, Play Console의 앱 서명 화면에 있는 **앱 서명 키 인증서**의 SHA-256을 `sha256_cert_fingerprints`에 더하고 사이트를 배포합니다. 업로드 키의 지문은 APK를 직접 설치해 시험할 때 쓰므로 남겨 둡니다.
