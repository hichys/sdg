use std::net::TcpStream;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::{Manager, RunEvent, Url};

const NEXT_PORT: u16 = 3751;
const NEXT_URL: &str = "http://127.0.0.1:3751/";

struct NextServer(Mutex<Option<Child>>);

fn wait_for_server(port: u16, attempts: u32) -> bool {
  for _ in 0..attempts {
    if TcpStream::connect(("127.0.0.1", port)).is_ok() {
      return true;
    }
    thread::sleep(Duration::from_millis(400));
  }
  false
}

fn spawn_next_server(app: &tauri::AppHandle) -> Result<Child, String> {
  let resource_dir = app
    .path()
    .resource_dir()
    .map_err(|error| format!("resource dir: {error}"))?;
  let next_dir = resource_dir.join("next");
  let server_js = next_dir.join("server.js");

  if !server_js.exists() {
    return Err(format!(
      "Next server missing at {}. Run npm run build:tauri first.",
      server_js.display()
    ));
  }

  Command::new("node")
    .arg("server.js")
    .current_dir(&next_dir)
    .env("PORT", NEXT_PORT.to_string())
    .env("HOSTNAME", "127.0.0.1")
    .env("HOST", "127.0.0.1")
    .stdout(Stdio::null())
    .stderr(Stdio::null())
    .spawn()
    .map_err(|error| {
      format!(
        "Failed to start Node (is it on PATH?): {error}. Next dir: {}",
        next_dir.display()
      )
    })
}

fn stop_next(server: &NextServer) {
  if let Ok(mut guard) = server.0.lock() {
    if let Some(mut child) = guard.take() {
      let _ = child.kill();
      let _ = child.wait();
    }
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .manage(NextServer(Mutex::new(None)))
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
        return Ok(());
      }

      let handle = app.handle().clone();
      let child = spawn_next_server(&handle).map_err(|message| {
        log::error!("{message}");
        std::io::Error::other(message)
      })?;

      *app.state::<NextServer>().0.lock().expect("next server lock") = Some(child);

      if !wait_for_server(NEXT_PORT, 75) {
        return Err(Box::new(std::io::Error::other(
          "Local Next server did not start in time",
        )));
      }

      if let Some(window) = app.get_webview_window("main") {
        let url = Url::parse(NEXT_URL).expect("valid next url");
        window.navigate(url)?;
      }

      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|app_handle, event| {
      if let RunEvent::Exit = event {
        stop_next(&app_handle.state::<NextServer>());
      }
    });
}
