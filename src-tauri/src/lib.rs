// 맥 앱 본체. 웹 화면(React)을 창에 띄우고, 웹에서 할 수 없는 일(claude 명령 실행)을 맡는다.
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Finder에서 연 앱은 터미널의 PATH를 모르므로, claude 명령이 흔히 설치되는 곳을 직접 찾는다.
fn find_claude() -> Option<PathBuf> {
  let home = std::env::var("HOME").unwrap_or_default();
  let candidates = [
    format!("{home}/.local/bin/claude"),
    format!("{home}/.claude/local/claude"),
    "/opt/homebrew/bin/claude".to_string(),
    "/usr/local/bin/claude".to_string(),
  ];
  candidates.iter().map(PathBuf::from).find(|p| p.exists())
}

/// 토큰 아끼기: Claude Code의 개인 설정(MCP 서버·스킬·CLAUDE.md·자동 메모리·플러그인)을 싣지 않는다.
/// 이것들이 실리면 카드 한 장 보낼 때마다 수십만 토큰이 붙는다. 로그인과 사용자가 고른 모델은 그대로다.
/// 빈 폴더에서 실행해 주변의 CLAUDE.md도 읽지 않게 한다.
fn lean_claude(bin: PathBuf, model: Option<String>) -> Command {
  let wd = std::env::temp_dir().join("cardboard-claude");
  let _ = std::fs::create_dir_all(&wd);
  let mut c = Command::new(bin);
  // 개발 중 다른 Claude 환경에서 물려받은 값이 섞이지 않게(특히 API 키가 있으면 구독 대신 API로 과금될 수 있음)
  for (k, _) in std::env::vars() {
    if k == "CLAUDECODE" || k.starts_with("CLAUDE_CODE_") || k == "ANTHROPIC_API_KEY" {
      c.env_remove(k);
    }
  }
  c.current_dir(wd).args(["-p", "--output-format", "text", "--safe-mode", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"]);
  if let Some(m) = model.filter(|m| !m.is_empty()) {
    c.args(["--model", &m]);
  }
  c
}

/// 실패 이유를 사람이 알아볼 수 있게 (claude는 오류를 stdout에 적기도 한다)
fn cli_error(out: &std::process::Output) -> String {
  let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
  let msg = if err.is_empty() { String::from_utf8_lossy(&out.stdout).trim().to_string() } else { err };
  format!("Claude 구독 호출 실패: {}", msg.chars().take(300).collect::<String>())
}

/// Claude 구독 방식: `claude -p`에 대화 내용을 넘기고 답을 받는다.
/// 도구는 모두 끄고(--tools ""), 앱이 만든 시스템 지시문만 쓴다.
#[tauri::command]
async fn claude_cli(system: String, prompt: String, model: Option<String>) -> Result<String, String> {
  tauri::async_runtime::spawn_blocking(move || {
    let bin = find_claude().ok_or("이 맥에서 claude 명령을 찾지 못했습니다. Claude Code를 설치하고 한 번 로그인해 주세요.")?;
    let mut child = lean_claude(bin, model)
      .args(["--tools", "", "--system-prompt", &system])
      .stdin(Stdio::piped())
      .stdout(Stdio::piped())
      .stderr(Stdio::piped())
      .spawn()
      .map_err(|e| format!("claude 명령을 실행하지 못했습니다: {e}"))?;
    child
      .stdin
      .take()
      .ok_or("입력 연결 실패")?
      .write_all(prompt.as_bytes())
      .map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
      Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
      Err(cli_error(&out))
    }
  })
  .await
  .map_err(|e| e.to_string())?
}

// ---------------- 파일 저장 ----------------
// 프로젝트 하나 = 폴더 하나 (<저장 폴더>/<프로젝트 이름>/). 안에 .cardboard/와 cards/가 있다.

fn home() -> PathBuf {
  PathBuf::from(std::env::var("HOME").unwrap_or_default())
}

/// 이름에 경로 문자가 섞여 저장 폴더 밖으로 나가지 않게 막는다
fn safe_join(root: &str, dir: &str) -> Result<PathBuf, String> {
  if dir.is_empty() || dir.contains('/') || dir.contains('\\') || dir == "." || dir == ".." {
    return Err(format!("폴더 이름이 올바르지 않습니다: {dir}"));
  }
  Ok(Path::new(root).join(dir))
}

fn rel_ok(rel: &str) -> bool {
  !rel.split('/').any(|p| p.is_empty() || p == "..") && (rel.starts_with(".cardboard/") || rel.starts_with("cards/"))
}

/// 기본 저장 폴더: ~/Documents/Cardboard
#[tauri::command]
fn default_data_dir() -> Result<String, String> {
  let p = home().join("Documents").join("Cardboard");
  std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
  Ok(p.to_string_lossy().to_string())
}

/// 저장 폴더 안의 프로젝트 목록: (폴더 이름, project.json 내용)
#[tauri::command]
fn list_projects(root: String) -> Result<Vec<(String, String)>, String> {
  std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
  let mut out = vec![];
  for entry in std::fs::read_dir(&root).map_err(|e| e.to_string())? {
    let entry = entry.map_err(|e| e.to_string())?;
    let pj = entry.path().join(".cardboard").join("project.json");
    if let Ok(text) = std::fs::read_to_string(&pj) {
      out.push((entry.file_name().to_string_lossy().to_string(), text));
    }
  }
  Ok(out)
}

fn collect(base: &Path, dir: &Path, out: &mut HashMap<String, String>) {
  if let Ok(rd) = std::fs::read_dir(dir) {
    for e in rd.flatten() {
      let p = e.path();
      if p.is_dir() {
        collect(base, &p, out);
      } else if matches!(p.extension().and_then(|x| x.to_str()), Some("md") | Some("json")) {
        if let (Ok(rel), Ok(text)) = (p.strip_prefix(base), std::fs::read_to_string(&p)) {
          out.insert(rel.to_string_lossy().replace('\\', "/"), text);
        }
      }
    }
  }
}

/// 프로젝트 폴더의 파일을 모두 읽는다 (.cardboard/, cards/)
#[tauri::command]
fn read_project(root: String, dir: String) -> Result<HashMap<String, String>, String> {
  let base = safe_join(&root, &dir)?;
  let mut out = HashMap::new();
  collect(&base, &base.join(".cardboard"), &mut out);
  collect(&base, &base.join("cards"), &mut out);
  Ok(out)
}

/// 프로젝트 파일을 쓴다. 내용이 같은 파일은 건드리지 않고(다른 앱·동기화 도구가 헷갈리지 않게),
/// prune이면 더 이상 없는 카드 파일·탭 파일을 지운다.
#[tauri::command]
fn write_project(root: String, dir: String, files: HashMap<String, String>, prune: bool) -> Result<(), String> {
  let base = safe_join(&root, &dir)?;
  for (rel, text) in &files {
    if !rel_ok(rel) {
      return Err(format!("잘못된 파일 경로: {rel}"));
    }
    let p = base.join(rel);
    if std::fs::read_to_string(&p).map(|old| &old == text).unwrap_or(false) {
      continue;
    }
    if let Some(parent) = p.parent() {
      std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // 쓰다가 끊겨도 파일이 깨지지 않게: 임시 파일에 쓴 뒤 바꿔치기
    let tmp = p.with_extension("tmp~");
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
  }
  if prune {
    let mut existing = HashMap::new();
    collect(&base, &base.join("cards"), &mut existing);
    collect(&base, &base.join(".cardboard").join("canvas"), &mut existing);
    for rel in existing.keys() {
      if !files.contains_key(rel) {
        let _ = std::fs::remove_file(base.join(rel));
      }
    }
  }
  Ok(())
}

/// 프로젝트 이름이 바뀌면 폴더 이름도 바꾼다. 이미 있는 이름이면 그대로 둔다.
#[tauri::command]
fn rename_project_dir(root: String, from: String, to: String) -> Result<String, String> {
  let a = safe_join(&root, &from)?;
  let b = safe_join(&root, &to)?;
  if b.exists() {
    return Ok(from);
  }
  std::fs::rename(&a, &b).map_err(|e| e.to_string())?;
  Ok(to)
}

/// 앱 안의 휴지통 폴더: <저장 폴더>/.trash (점으로 시작해서 Obsidian·Finder 목록에 잘 안 보임)
fn trash_dir(root: &str) -> PathBuf {
  Path::new(root).join(".trash")
}

/// 프로젝트 삭제: 앱 안의 휴지통으로 옮긴다(홈 화면의 휴지통에서 되돌릴 수 있음)
#[tauri::command]
fn trash_project(root: String, dir: String) -> Result<(), String> {
  let src = safe_join(&root, &dir)?;
  if !src.exists() {
    return Ok(());
  }
  let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
  let t = trash_dir(&root);
  std::fs::create_dir_all(&t).map_err(|e| e.to_string())?;
  std::fs::rename(&src, t.join(format!("{dir}__{stamp}"))).map_err(|e| format!("휴지통으로 옮기지 못했습니다: {e}"))
}

/// 휴지통 목록: (휴지통 안 폴더 이름, 지운 시각(초), project.json 내용)
#[tauri::command]
fn list_trash(root: String) -> Result<Vec<(String, u64, String)>, String> {
  let mut out = vec![];
  if let Ok(rd) = std::fs::read_dir(trash_dir(&root)) {
    for e in rd.flatten() {
      let name = e.file_name().to_string_lossy().to_string();
      let stamp = name.rsplit("__").next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
      if let Ok(text) = std::fs::read_to_string(e.path().join(".cardboard").join("project.json")) {
        out.push((name, stamp, text));
      }
    }
  }
  Ok(out)
}

/// 휴지통에서 되돌리기: 원래 이름(겹치면 뒤에 번호)으로 저장 폴더에 되돌린다
#[tauri::command]
fn restore_project(root: String, item: String) -> Result<String, String> {
  let src = trash_dir(&root).join(safe_join(".", &item)?.file_name().ok_or("잘못된 이름")?);
  let base = item.rsplit_once("__").map(|(a, _)| a.to_string()).unwrap_or(item.clone());
  let mut name = base.clone();
  let mut i = 2;
  while Path::new(&root).join(&name).exists() {
    name = format!("{base} ({i})");
    i += 1;
  }
  std::fs::rename(&src, Path::new(&root).join(&name)).map_err(|e| e.to_string())?;
  Ok(name)
}

/// 휴지통에서 완전히 삭제: 맥의 휴지통(Finder)으로 보낸다(실수해도 마지막으로 한 번 더 되살릴 수 있게)
#[tauri::command]
fn purge_project(root: String, item: String) -> Result<(), String> {
  let src = trash_dir(&root).join(safe_join(".", &item)?.file_name().ok_or("잘못된 이름")?);
  if !src.exists() {
    return Ok(());
  }
  let dst = home().join(".Trash").join(format!("Cardboard - {item}"));
  std::fs::rename(&src, &dst).map_err(|e| e.to_string())
}

/// 내보내기 파일 쓰기(경로는 저장 창에서 사용자가 고른 곳)
#[tauri::command]
fn write_text_file(path: String, text: String) -> Result<(), String> {
  std::fs::write(&path, text).map_err(|e| e.to_string())
}

/// 임시 폴더에 파일을 만들고 경로를 돌려준다 (PDF 인쇄용 문서 등)
#[tauri::command]
fn write_temp_file(name: String, text: String) -> Result<String, String> {
  let p = std::env::temp_dir().join(name.replace('/', "_"));
  std::fs::write(&p, text).map_err(|e| e.to_string())?;
  Ok(p.to_string_lossy().to_string())
}

fn osascript(script: &str) -> Result<Option<String>, String> {
  let out = Command::new("osascript").args(["-e", script]).output().map_err(|e| e.to_string())?;
  if out.status.success() {
    Ok(Some(String::from_utf8_lossy(&out.stdout).trim().to_string()))
  } else {
    Ok(None) // 사용자가 취소함
  }
}

fn esc(s: &str) -> String {
  s.replace('\\', "\\\\").replace('"', "\\\"")
}

/// 맥 기본 "폴더 고르기" 창
#[tauri::command]
async fn pick_folder(prompt: String) -> Result<Option<String>, String> {
  tauri::async_runtime::spawn_blocking(move || osascript(&format!("POSIX path of (choose folder with prompt \"{}\")", esc(&prompt))))
    .await
    .map_err(|e| e.to_string())?
}

/// 맥 기본 "저장" 창
#[tauri::command]
async fn pick_save_path(name: String) -> Result<Option<String>, String> {
  tauri::async_runtime::spawn_blocking(move || osascript(&format!("POSIX path of (choose file name with prompt \"저장할 곳\" default name \"{}\")", esc(&name))))
    .await
    .map_err(|e| e.to_string())?
}

/// 기본 브라우저로 주소 열기 / Finder에서 보여 주기 / 파일을 기본 앱으로 열기
#[tauri::command]
fn open_external(target: String, reveal: bool) -> Result<(), String> {
  let mut cmd = Command::new("open");
  if reveal {
    cmd.arg("-R");
  }
  cmd.arg(&target).spawn().map_err(|e| e.to_string())?;
  Ok(())
}

/// 바로가기 열기: 링크는 기본 브라우저, 파일·폴더는 기본 앱.
/// 실행 파일·설치 파일은 열면 코드가 실행되므로 열지 않고 Finder에서 보여 주기만 한다. 반환값 true = 보여 주기만 함.
#[tauri::command]
fn open_shortcut(kind: String, target: String) -> Result<bool, String> {
  if kind == "url" {
    let lower = target.to_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:")) {
      return Err("http(s) 주소만 열 수 있습니다".into());
    }
    Command::new("open").arg(&target).spawn().map_err(|e| e.to_string())?;
    return Ok(false);
  }
  let p = Path::new(&target);
  if !p.is_absolute() || !p.exists() {
    return Err("이 맥에서 파일을 찾을 수 없습니다(옮겼거나 다른 기기의 파일)".into());
  }
  let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
  let runnable = ["app", "command", "tool", "sh", "zsh", "bash", "terminal", "workflow", "scpt", "applescript", "pkg", "mpkg", "dmg", "jar", "py", "rb", "pl"];
  let executable_bit = {
    use std::os::unix::fs::PermissionsExt;
    p.is_file() && ext.is_empty() && p.metadata().map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false)
  };
  let reveal = runnable.contains(&ext.as_str()) || executable_bit;
  let mut cmd = Command::new("open");
  if reveal {
    cmd.arg("-R");
  }
  cmd.arg(&target).spawn().map_err(|e| e.to_string())?;
  Ok(reveal)
}

/// 맥 기본 "파일 고르기" 창
#[tauri::command]
async fn pick_file(prompt: String) -> Result<Option<String>, String> {
  tauri::async_runtime::spawn_blocking(move || osascript(&format!("POSIX path of (choose file with prompt \"{}\")", esc(&prompt))))
    .await
    .map_err(|e| e.to_string())?
}

/// Google 로그인: 브라우저에서 로그인한 뒤 돌아오는 주소(http://127.0.0.1:포트)를 기다렸다가
/// 주소 뒤의 토큰 정보를 돌려준다. (토큰은 주소의 # 뒤에 있어 페이지의 스크립트가 다시 보내 준다)
#[tauri::command]
async fn oauth_wait(port: u16) -> Result<String, String> {
  tauri::async_runtime::spawn_blocking(move || {
    let listener = TcpListener::bind(("127.0.0.1", port)).map_err(|e| format!("로그인 창을 받을 수 없습니다({port}번 포트 사용 중): {e}"))?;
    let started = SystemTime::now();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    loop {
      if started.elapsed().unwrap_or_default() > Duration::from_secs(300) {
        return Err("로그인 시간이 지났습니다. 다시 시도해 주세요.".into());
      }
      let (mut stream, _) = match listener.accept() {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
          std::thread::sleep(Duration::from_millis(150));
          continue;
        }
        Err(e) => return Err(e.to_string()),
      };
      let _ = stream.set_nonblocking(false);
      let mut buf = [0u8; 8192];
      let n = stream.read(&mut buf).unwrap_or(0);
      let req = String::from_utf8_lossy(&buf[..n]).to_string();
      let path = req.split_whitespace().nth(1).unwrap_or("/").to_string();
      if let Some(q) = path.strip_prefix("/done?") {
        let body = "<html><meta charset=utf-8><body style='font-family:-apple-system;padding:40px'>로그인되었습니다. 이 창을 닫고 Cardboard로 돌아가세요.</body></html>";
        let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\r\n{}", body.len(), body);
        return Ok(q.to_string());
      }
      // 첫 방문: # 뒤의 토큰을 /done?으로 다시 보내는 작은 페이지
      let body = "<html><meta charset=utf-8><script>location.replace('/done?'+(location.hash.slice(1)||location.search.slice(1)))</script></html>";
      let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\r\n{}", body.len(), body);
    }
  })
  .await
  .map_err(|e| e.to_string())?
}

/// 링크 내용 가져오기(유튜브 자막·웹 글). 브라우저는 다른 사이트 내용을 직접 못 읽어서 앱이 대신 받는다.
#[tauri::command]
async fn fetch_url(url: String) -> Result<String, String> {
  if !(url.starts_with("https://") || url.starts_with("http://")) {
    return Err("주소는 http(s)로 시작해야 합니다".into());
  }
  tauri::async_runtime::spawn_blocking(move || {
    let out = Command::new("/usr/bin/curl")
      .args([
        "-sSL", "--max-time", "30", "--compressed",
        "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        "-H", "Accept-Language: ko-KR,ko;q=0.9,en;q=0.8",
        &url,
      ])
      .output()
      .map_err(|e| e.to_string())?;
    if out.status.success() {
      Ok(String::from_utf8_lossy(&out.stdout).to_string())
    } else {
      Err(format!("가져오지 못했습니다: {}", String::from_utf8_lossy(&out.stderr).trim()))
    }
  })
  .await
  .map_err(|e| e.to_string())?
}

/// 임시 폴더에 바이너리 파일 쓰기(base64) — 구독 방식에서 PDF를 Claude Code가 읽게 할 때
#[tauri::command]
fn write_temp_b64(name: String, b64: String) -> Result<String, String> {
  fn decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let mut buf = 0u32;
    let mut bits = 0;
    for c in s.bytes() {
      let v = match c {
        b'A'..=b'Z' => c - b'A',
        b'a'..=b'z' => c - b'a' + 26,
        b'0'..=b'9' => c - b'0' + 52,
        b'+' => 62,
        b'/' => 63,
        b'=' | b'\n' | b'\r' => continue,
        _ => return None,
      } as u32;
      buf = (buf << 6) | v;
      bits += 6;
      if bits >= 8 {
        bits -= 8;
        out.push((buf >> bits) as u8);
      }
    }
    Some(out)
  }
  let bytes = decode(&b64).ok_or("파일 내용이 올바르지 않습니다")?;
  let dir = std::env::temp_dir().join("cardboard-import");
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let p = dir.join(name.replace('/', "_"));
  std::fs::write(&p, bytes).map_err(|e| e.to_string())?;
  Ok(p.to_string_lossy().to_string())
}

/// 구독 방식으로 파일(PDF 등)을 읽고 답하게 하기: 읽기 도구만 허용
#[tauri::command]
async fn claude_cli_file(system: String, prompt: String, file: String, model: Option<String>) -> Result<String, String> {
  tauri::async_runtime::spawn_blocking(move || {
    let bin = find_claude().ok_or("이 맥에서 claude 명령을 찾지 못했습니다. Claude Code를 설치하고 한 번 로그인해 주세요.")?;
    let dir = Path::new(&file).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    let mut child = lean_claude(bin, model)
      .args(["--tools", "Read", "--allowedTools", "Read", "--add-dir", &dir, "--system-prompt", &system])
      .stdin(Stdio::piped())
      .stdout(Stdio::piped())
      .stderr(Stdio::piped())
      .spawn()
      .map_err(|e| format!("claude 명령을 실행하지 못했습니다: {e}"))?;
    child.stdin.take().ok_or("입력 연결 실패")?.write_all(format!("{prompt}\n\n자료 파일: {file}\n(위 파일을 Read 도구로 읽으세요)").as_bytes()).map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
      Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
      Err(cli_error(&out))
    }
  })
  .await
  .map_err(|e| e.to_string())?
}

/// Google 토큰 받기용 POST (macOS 기본 curl 사용 — 추가 라이브러리 없이)
#[tauri::command]
async fn http_post_form(url: String, body: String) -> Result<String, String> {
  tauri::async_runtime::spawn_blocking(move || {
    let mut child = Command::new("/usr/bin/curl")
      .args(["-sS", "-X", "POST", "-H", "Content-Type: application/x-www-form-urlencoded", "--data-binary", "@-", &url])
      .stdin(Stdio::piped())
      .stdout(Stdio::piped())
      .stderr(Stdio::piped())
      .spawn()
      .map_err(|e| e.to_string())?;
    child.stdin.take().ok_or("입력 연결 실패")?.write_all(body.as_bytes()).map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
      Ok(String::from_utf8_lossy(&out.stdout).to_string())
    } else {
      Err(format!("인터넷 연결을 확인하세요: {}", String::from_utf8_lossy(&out.stderr).trim()))
    }
  })
  .await
  .map_err(|e| e.to_string())?
}

// ---------------- 스페이스바 화면 이동 중 커서 깜빡임 막기 (맥) ----------------
// 맥은 키 입력이 들어올 때마다 "타자 치는 중"으로 보고 마우스 커서를 숨긴다(마우스를 움직이면 다시 보임).
// 스페이스바를 꾹 누르고 끌면 초당 수십 번 오는 "자동 반복" 입력마다 커서가 숨었다 나타나 깜빡인다.
// 그래서 캔버스에 있을 때(글 쓰는 칸이 아닐 때)는 스페이스 누름을 앱 맨 앞에서 받아 웹 화면으로 보내지 않고,
// 대신 "스페이스 눌림" 신호만 따로 보낸다. 웹 화면이 키 입력을 받지 않으니 맥이 커서를 숨기지 않는다.
// 떼는 입력은 그대로 전달되어 화면 이동이 끝난다. 결과는 웹 브라우저(크롬)와 같다.
// 추가 라이브러리 없이 맥 기본 Objective-C 런타임을 직접 부른다.
#[cfg(target_os = "macos")]
mod spacepan {
  use std::ffi::{c_char, c_void};
  use std::sync::atomic::{AtomicBool, Ordering};

  pub static ACTIVE: AtomicBool = AtomicBool::new(false);
  pub static APP: std::sync::OnceLock<tauri::AppHandle> = std::sync::OnceLock::new();

  #[link(name = "objc")]
  unsafe extern "C" {
    fn objc_getClass(name: *const c_char) -> *mut c_void;
    fn sel_registerName(name: *const c_char) -> *mut c_void;
    fn objc_msgSend();
  }
  unsafe extern "C" {
    static _NSConcreteGlobalBlock: c_void;
  }

  #[repr(C)]
  struct Descriptor {
    reserved: usize,
    size: usize,
  }
  #[repr(C)]
  struct Block {
    isa: *const c_void,
    flags: i32,
    reserved: i32,
    invoke: unsafe extern "C" fn(*const Block, *mut c_void) -> *mut c_void,
    descriptor: *const Descriptor,
  }
  unsafe impl Sync for Block {}
  static DESCRIPTOR: Descriptor = Descriptor { reserved: 0, size: std::mem::size_of::<Block>() };

  unsafe fn sel(name: &std::ffi::CStr) -> *mut c_void {
    unsafe { sel_registerName(name.as_ptr()) }
  }

  /// 키 입력마다 불린다: 캔버스에서 스페이스(키 코드 49)를 누르면 웹 화면에 넘기지 않고 신호만 보낸다
  unsafe extern "C" fn handler(_b: *const Block, event: *mut c_void) -> *mut c_void {
    if event.is_null() || !ACTIVE.load(Ordering::Relaxed) {
      return event;
    }
    unsafe {
      let key_code: unsafe extern "C" fn(*mut c_void, *mut c_void) -> u16 = std::mem::transmute(objc_msgSend as *const ());
      let is_repeat: unsafe extern "C" fn(*mut c_void, *mut c_void) -> bool = std::mem::transmute(objc_msgSend as *const ());
      let flags: unsafe extern "C" fn(*mut c_void, *mut c_void) -> u64 = std::mem::transmute(objc_msgSend as *const ());
      // ⌘·⌃·⌥와 함께 누른 스페이스(단축키)는 그대로 둔다
      let mods = flags(event, sel(c"modifierFlags")) & ((1 << 20) | (1 << 18) | (1 << 19));
      if key_code(event, sel(c"keyCode")) == 49 && mods == 0 {
        if !is_repeat(event, sel(c"isARepeat")) {
          if let Some(app) = APP.get() {
            use tauri::Emitter;
            let _ = app.emit("space-down", ());
          }
        }
        return std::ptr::null_mut();
      }
    }
    event
  }

  /// 앱 시작 때 한 번(메인 스레드): 키 입력 감시 등록
  pub fn install() {
    unsafe {
      let block: &'static Block = Box::leak(Box::new(Block {
        isa: &_NSConcreteGlobalBlock as *const c_void,
        flags: 1 << 28, // 전역 블록
        reserved: 0,
        invoke: handler,
        descriptor: &DESCRIPTOR,
      }));
      let cls = objc_getClass(c"NSEvent".as_ptr());
      if cls.is_null() {
        return;
      }
      let add: unsafe extern "C" fn(*mut c_void, *mut c_void, u64, *const Block) -> *mut c_void = std::mem::transmute(objc_msgSend as *const ());
      let monitor = add(cls, sel(c"addLocalMonitorForEventsMatchingMask:handler:"), 1 << 10, block);
      // 감시 객체는 앱이 끝날 때까지 쓰므로 붙잡아 둔다
      let retain: unsafe extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void = std::mem::transmute(objc_msgSend as *const ());
      if !monitor.is_null() {
        retain(monitor, sel(c"retain"));
      }
    }
  }
}

/// 캔버스에 있고 글 쓰는 칸이 아닐 때 on — 이때만 스페이스를 앱이 가로챈다
#[tauri::command]
fn set_space_pan(on: bool) {
  #[cfg(target_os = "macos")]
  spacepan::ACTIVE.store(on, std::sync::atomic::Ordering::Relaxed);
  #[cfg(not(target_os = "macos"))]
  let _ = on;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      #[cfg(target_os = "macos")]
      {
        let _ = spacepan::APP.set(app.handle().clone());
        let _ = app.handle().run_on_main_thread(spacepan::install);
      }
      #[cfg(not(target_os = "macos"))]
      let _ = app;
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      claude_cli,
      default_data_dir,
      list_projects,
      read_project,
      write_project,
      rename_project_dir,
      trash_project,
      list_trash,
      restore_project,
      purge_project,
      write_text_file,
      write_temp_file,
      pick_folder,
      pick_save_path,
      open_external,
      oauth_wait,
      http_post_form,
      set_space_pan,
      fetch_url,
      write_temp_b64,
      claude_cli_file,
      open_shortcut,
      pick_file
    ])
    .run(tauri::generate_context!())
    .expect("앱을 시작하지 못했습니다");
}
