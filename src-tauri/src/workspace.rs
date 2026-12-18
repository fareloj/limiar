use crate::decisions::ApiResult;
use serde::Serialize;
use std::{
    fs::{self, File},
    io::{ErrorKind, Read, Write},
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const MAX_BYTES: u64 = 64 * 1024 * 1024;
const IO_ERROR: &str =
    "Não foi possível acessar o arquivo do workspace. Confira a pasta e as permissões.";

#[derive(Serialize)]
pub(crate) struct OpenedWorkspace {
    name: String,
    document: String,
}

fn basename(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Workspace local".into())
}

fn verify_document(document: &str) -> ApiResult<()> {
    if document.len() as u64 > MAX_BYTES {
        return Err("O workspace excede 64 MiB.".into());
    }
    let parsed: serde_json::Value =
        serde_json::from_str(document).map_err(|_| "O arquivo não contém um JSON válido.")?;
    if parsed["format"] != "limiar.workspace" || parsed["version"] != 1 {
        return Err("Formato ou versão de workspace não reconhecido.".into());
    }
    Ok(())
}

fn read_document(file: File) -> ApiResult<String> {
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| IO_ERROR)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("O workspace excede 64 MiB.".into());
    }
    let document = String::from_utf8(bytes).map_err(|_| "O workspace precisa estar em UTF-8.")?;
    verify_document(&document)?;
    Ok(document)
}

fn write_document(path: &Path, document: &str) -> ApiResult<()> {
    verify_document(document)?;
    let parent = path.parent().ok_or(IO_ERROR)?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent).map_err(|_| IO_ERROR)?;
    temporary
        .write_all(document.as_bytes())
        .map_err(|_| IO_ERROR)?;
    temporary.as_file().sync_all().map_err(|_| IO_ERROR)?;
    temporary.persist(path).map_err(|_| IO_ERROR)?;
    Ok(())
}

fn autosave_path(app: &AppHandle) -> ApiResult<PathBuf> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|_| IO_ERROR)?
        .join("autosave.v1.json"))
}

#[tauri::command]
pub(crate) async fn save_workspace(app: AppHandle, document: String) -> ApiResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = app
            .dialog()
            .file()
            .set_title("Salvar workspace do Limiar")
            .set_file_name("workspace.limiar.json")
            .add_filter("Workspace do Limiar", &["json"])
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = path.into_path().map_err(|_| IO_ERROR)?;
        write_document(&path, &document)?;
        Ok(Some(basename(&path)))
    })
    .await
    .map_err(|_| IO_ERROR)?
}

#[tauri::command]
pub(crate) async fn open_workspace(app: AppHandle) -> ApiResult<Option<OpenedWorkspace>> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = app
            .dialog()
            .file()
            .set_title("Abrir workspace do Limiar")
            .add_filter("Workspace do Limiar", &["json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = path.into_path().map_err(|_| IO_ERROR)?;
        let document = read_document(File::open(&path).map_err(|_| IO_ERROR)?)?;
        Ok(Some(OpenedWorkspace {
            name: basename(&path),
            document,
        }))
    })
    .await
    .map_err(|_| IO_ERROR)?
}

#[tauri::command]
pub(crate) async fn load_autosave(app: AppHandle) -> ApiResult<Option<String>> {
    let path = autosave_path(&app)?;
    match File::open(path) {
        Ok(file) => read_document(file).map(Some),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(IO_ERROR.into()),
    }
}

#[tauri::command]
pub(crate) async fn write_autosave(app: AppHandle, document: String) -> ApiResult<()> {
    let path = autosave_path(&app)?;
    let folder = path.parent().ok_or(IO_ERROR)?;
    fs::create_dir_all(folder).map_err(|_| IO_ERROR)?;
    write_document(&path, &document)
}

#[tauri::command]
pub(crate) async fn disable_autosave(app: AppHandle) -> ApiResult<()> {
    match fs::remove_file(autosave_path(&app)?) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err(IO_ERROR.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replace_preserves_the_last_valid_workspace() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("test.limiar.json");
        let first = r#"{"format":"limiar.workspace","version":1,"savedAt":1}"#;
        let second = r#"{"format":"limiar.workspace","version":1,"savedAt":2}"#;
        write_document(&path, first).unwrap();
        assert!(write_document(&path, r#"{"version":4}"#).is_err());
        assert_eq!(read_document(File::open(&path).unwrap()).unwrap(), first);
        write_document(&path, second).unwrap();
        assert_eq!(read_document(File::open(&path).unwrap()).unwrap(), second);
        assert_eq!(fs::read_dir(folder.path()).unwrap().count(), 1);
    }
}
