# Supabase 메일 문구 (한국어)

Supabase 대시보드 → Authentication → **Email Templates**에 그대로 붙여 넣습니다. `{{ .ConfirmationURL }}`은 Supabase가 링크로 바꿉니다. 지우지 마세요.

## Confirm signup (가입 확인)

**Subject**
```
[딜러 마스터] 이메일 주소를 확인해 주세요
```

**Body (HTML)**
```html
<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1a1a1a">
  <h2 style="margin:0 0 16px">딜러 마스터 가입을 마무리해 주세요</h2>
  <p style="line-height:1.6">아래 버튼을 누르면 가입이 끝나고 크레딧 상점으로 돌아갑니다. 지금까지 모은 크레딧은 그대로 남습니다.</p>
  <p style="margin:24px 0">
    <a href="{{ .ConfirmationURL }}" style="background:#16a34a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block">이메일 확인하기</a>
  </p>
  <p style="line-height:1.6;font-size:13px;color:#555">가입을 요청한 기기의 브라우저에서 눌러 주세요. 직접 요청하지 않았다면 이 메일을 무시하면 됩니다.</p>
  <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
  <p style="font-size:12px;color:#888">딜러 마스터 · 스노스튜디오 · https://dealermaster.site</p>
</div>
```

## Reset password (비밀번호 재설정)

**Subject**
```
[딜러 마스터] 비밀번호 재설정 안내
```

**Body (HTML)**
```html
<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1a1a1a">
  <h2 style="margin:0 0 16px">비밀번호를 새로 정해 주세요</h2>
  <p style="line-height:1.6">아래 버튼을 누르면 새 비밀번호를 입력하는 화면이 열립니다.</p>
  <p style="margin:24px 0">
    <a href="{{ .ConfirmationURL }}" style="background:#16a34a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block">비밀번호 재설정</a>
  </p>
  <p style="line-height:1.6;font-size:13px;color:#555">재설정을 요청한 기기의 브라우저에서 눌러 주세요. 링크는 1시간 동안 쓸 수 있습니다. 요청하지 않았다면 이 메일을 무시하면 되고, 비밀번호는 바뀌지 않습니다.</p>
  <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
  <p style="font-size:12px;color:#888">딜러 마스터 · 스노스튜디오 · https://dealermaster.site</p>
</div>
```

> "요청한 기기의 브라우저에서" 문장은 앱이 PKCE 방식(`src/auth/supabase.ts`)이라 넣었습니다. 다른 기기에서 링크를 열면 로그인이 되지 않습니다.
