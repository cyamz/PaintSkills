// M7: Deterministic storyboard / GIF / MP4 exporter driven by #film=1 + window.__paintFilm.
// Reuses audit-page.mjs's zero-dep CDP harness; --story needs only Chrome/Edge,
// while --out *.gif / *.mp4 invokes system ffmpeg (no npm deps).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { openCdpSession, resolveServeTarget, startStaticServer } from "./audit-page.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function checkFfmpeg(ffmpegBin) {
  const r = spawnSync(ffmpegBin, ["-version"], { encoding: "utf-8" });
  return r.status === 0;
}

/**
 * Exports a compiled PaintSkills HTML page into:
 *   - Storyboard beat PNGs + timeline.json (`storyDir`) — Chrome/Edge only, no ffmpeg needed
 *   - Deterministic GIF or MP4 (`outPath`) — steps window.__paintFilm.seek(t) frame-by-frame + ffmpeg
 */
export async function recordPage(htmlPath, {
  outPath = null,
  storyDir = null,
  width = 1280,
  height = 720,
  fps = null,
  chromePath = null,
  ffmpegBin = process.env.FFMPEG || "ffmpeg",
} = {}) {
  const absHtml = resolve(htmlPath);
  if (!existsSync(absHtml)) throw new Error(`HTML page not found: ${absHtml}`);
  if (!outPath && !storyDir) throw new Error("Specify --story <dir> and/or --out <file.mp4|file.gif>.");

  const ext = outPath ? extname(outPath).toLowerCase() : "";
  if (outPath && ext !== ".mp4" && ext !== ".gif") {
    throw new Error(`Unsupported output format "${ext}" (expected .mp4 or .gif).`);
  }
  if (outPath && !checkFfmpeg(ffmpegBin)) {
    throw new Error(`ffmpeg not found ("${ffmpegBin}"); install ffmpeg or use --story <dir> for PNG storyboards.`);
  }

  const target = resolveServeTarget(absHtml);
  const { server, port } = await startStaticServer(target.rootDir);
  const cdp = await openCdpSession({ chromePath, width, height });
  const framesDir = outPath ? mkdtempSync(join(tmpdir(), "ps-film-")) : null;

  try {
    await cdp.setViewport(width, height);
    const url = `http://127.0.0.1:${port}${target.urlPath}#film=1`;
    await cdp.navigate(url, 800);

    const film = await cdp.evaluate(`(() => {
      const f = window.__paintFilm;
      if (!f || typeof f.seek !== "function") return null;
      return { duration: f.duration, beats: f.beats };
    })()`);
    if (!film || !Array.isArray(film.beats) || !film.beats.length) {
      throw new Error("Page does not expose window.__paintFilm (rebuild it with PaintSkills v1.2+).");
    }

    const storyFiles = [];
    if (storyDir) {
      const absStory = resolve(storyDir);
      await mkdir(absStory, { recursive: true });
      for (let i = 0; i < film.beats.length; i++) {
        const b = film.beats[i];
        await cdp.evaluate(`window.__paintFilm.seek(${Number(b.t) + 0.1})`);
        await sleep(160);
        const b64 = await cdp.screenshotBase64();
        const file = join(absStory, `${String(i + 1).padStart(2, "0")}-${b.id}.png`);
        await writeFile(file, Buffer.from(b64, "base64"));
        storyFiles.push(file);
      }
      const timelinePath = join(absStory, "timeline.json");
      await writeFile(timelinePath, JSON.stringify({ duration: film.duration, width, height, beats: film.beats }, null, 2) + "\n", "utf-8");
      storyFiles.push(timelinePath);
    }

    let videoPath = null;
    if (outPath) {
      const effectiveFps = fps || (ext === ".gif" ? 12 : 24);
      const totalFrames = Math.max(1, Math.ceil(film.duration * effectiveFps));
      for (let i = 0; i < totalFrames; i++) {
        const t = i / effectiveFps;
        await cdp.evaluate(`window.__paintFilm.seek(${t.toFixed(4)})`);
        await sleep(30);
        const b64 = await cdp.screenshotBase64();
        await writeFile(join(framesDir, `frame_${String(i).padStart(5, "0")}.png`), Buffer.from(b64, "base64"));
      }
      const absOut = resolve(outPath);
      await mkdir(dirname(absOut), { recursive: true });
      const inputPattern = join(framesDir, "frame_%05d.png");
      const ffArgs = ext === ".gif"
        ? ["-y", "-framerate", String(effectiveFps), "-i", inputPattern, "-vf", "split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse", absOut]
        : ["-y", "-framerate", String(effectiveFps), "-i", inputPattern, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", absOut];
      const enc = spawnSync(ffmpegBin, ffArgs, { encoding: "utf-8" });
      if (enc.status !== 0) {
        throw new Error(`ffmpeg failed (exit ${enc.status}): ${(enc.stderr || "").slice(-400)}`);
      }
      videoPath = absOut;
    }

    return {
      ok: true,
      duration: film.duration,
      beats: film.beats.length,
      storyFiles,
      videoPath,
    };
  } finally {
    await cdp.close();
    server.close();
    if (framesDir) try { rmSync(framesDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
