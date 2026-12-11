use std::env;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::thread;

const HOST: &str = "127.0.0.1:8931";

fn main() {
    let root = env::current_dir().expect("could not read the current folder");
    let listener = TcpListener::bind(HOST).unwrap_or_else(|error| {
        eprintln!("Could not start PixelFlow on http://localhost:8931: {error}");
        eprintln!("Is another server already using port 8931?");
        std::process::exit(1);
    });

    println!("✦ PixelFlow is running at http://localhost:8931");
    println!("  Press Ctrl+C to stop it.");

    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                let root = root.clone();
                thread::spawn(move || handle_connection(stream, &root));
            }
            Err(error) => eprintln!("Connection error: {error}"),
        }
    }
}

fn handle_connection(mut stream: TcpStream, root: &Path) {
    let mut buffer = [0_u8; 8192];
    let Ok(bytes_read) = stream.read(&mut buffer) else {
        return;
    };
    let request = String::from_utf8_lossy(&buffer[..bytes_read]);
    let Some(request_line) = request.lines().next() else {
        return;
    };
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let request_path = parts.next().unwrap_or("/");

    if method != "GET" && method != "HEAD" {
        respond(
            &mut stream,
            405,
            "text/plain; charset=utf-8",
            b"Method not allowed\n",
            method == "HEAD",
        );
        return;
    }

    let path = request_path.split('?').next().unwrap_or("/");
    let Some(relative_path) = safe_relative_path(path) else {
        respond(
            &mut stream,
            400,
            "text/plain; charset=utf-8",
            b"Bad request\n",
            method == "HEAD",
        );
        return;
    };

    let mut file_path = root.join(relative_path);
    if file_path.is_dir() {
        file_path.push("index.html");
    }

    match fs::read(&file_path) {
        Ok(contents) => {
            let content_type = content_type(&file_path);
            respond(&mut stream, 200, content_type, &contents, method == "HEAD");
        }
        Err(_) => {
            let body = b"PixelFlow could not find that file.\n";
            respond(
                &mut stream,
                404,
                "text/plain; charset=utf-8",
                body,
                method == "HEAD",
            );
        }
    }
}

fn safe_relative_path(request_path: &str) -> Option<PathBuf> {
    let clean = request_path.trim_start_matches('/');
    if clean.is_empty() {
        return Some(PathBuf::from("index.html"));
    }

    let mut path = PathBuf::new();
    for segment in clean.split('/') {
        let decoded = percent_decode(segment)?;
        if decoded.is_empty() || decoded == "." || decoded == ".." || decoded.contains(['\\', '\0'])
        {
            return None;
        }
        path.push(decoded);
    }
    Some(path)
}

fn percent_decode(input: &str) -> Option<String> {
    let mut output = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return None;
            }
            let high = hex_value(bytes[index + 1])?;
            let low = hex_value(bytes[index + 2])?;
            output.push((high * 16 + low) as char);
            index += 3;
        } else {
            output.push(bytes[index] as char);
            index += 1;
        }
    }
    Some(output)
}

fn hex_value(value: u8) -> Option<u8> {
    match value {
        b'0'..=b'9' => Some(value - b'0'),
        b'a'..=b'f' => Some(value - b'a' + 10),
        b'A'..=b'F' => Some(value - b'A' + 10),
        _ => None,
    }
}

fn content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("")
    {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        _ => "application/octet-stream",
    }
}

fn respond(stream: &mut TcpStream, status: u16, content_type: &str, body: &[u8], head_only: bool) {
    let status_text = match status {
        200 => "OK",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        _ => "Internal Server Error",
    };
    let headers = format!(
        "HTTP/1.1 {status} {status_text}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(headers.as_bytes());
    if !head_only {
        let _ = stream.write_all(body);
    }
}
