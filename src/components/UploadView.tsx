import { useRef, useState } from "react";
import { AlertCircle, AudioLines, Captions, FileVideo, Upload } from "lucide-react";

interface UploadViewProps {
  onFileSelected: (file: File) => void;
  isLoading: boolean;
  errorMessage: string | null;
}

const ACCEPTED_EXTENSIONS = ".mp4,.mov,.webm,.mkv,.m4v,.mp3,.wav,.m4a,.ogg,.aac";

export function UploadView({ onFileSelected, isLoading, errorMessage }: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onFileSelected(files[0]);
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[1040px] flex-col justify-center px-4 py-12 sm:px-6 lg:py-16">
      <div className="max-w-2xl">
        <h1
          className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-5xl"
          style={{ textWrap: "balance" }}
        >
          Klarere videolyd og ferdige undertekster på ett sted
        </h1>
        <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
          Last inn en video- eller lydfil for å dempe bakgrunnsstøy, forsterke stemmer, transkribere tale til redigerbar tekst med tidsstempler og eksportere med innbrente undertekster.
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !isLoading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (!isLoading) inputRef.current?.click();
          }
        }}
        aria-label="Velg eller slipp video- eller lydfil"
        className={`mt-10 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
          isDragging
            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-surface-elevated)]/60"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={`video/*,audio/*,${ACCEPTED_EXTENSIONS}`}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
          className="hidden"
        />

        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <Upload className="h-5 w-5" />
        </div>

        <p className="mt-5 text-base font-semibold text-[var(--text-primary)]">
          {isLoading ? "Åpner og analyserer lydspor..." : "Slipp en video- eller lydfil her, eller klikk for å velge"}
        </p>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          MP4 · MOV · WebM · MKV · MP3 · WAV · M4A · OGG
        </p>
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          All lydforbedring og videoeksport skjer lokalt i nettleseren din.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-3 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="mt-12 grid grid-cols-1 gap-8 border-t border-[var(--border-hairline)] pt-8 md:grid-cols-3">
        <div>
          <AudioLines className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
            01. Tydeligere lyd
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
            Fjern rumling, vind og sus mens stemmen løftes frem. Lytt til forskjellen med A/B-bryter i sanntid.
          </p>
        </div>

        <div>
          <Captions className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
            02. Automatisk transkribering
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
            Gjenkjenner tale automatisk med norsk som standard, deler inn i lesbare linjer og lar deg redigere hvert tidsstempel.
          </p>
        </div>

        <div>
          <FileVideo className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
            03. Ferdig eksport
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
            Tilpass farge, skrift og posisjon og last ned video med innbrente undertekster, ren WAV-lyd, SRT, VTT eller TXT.
          </p>
        </div>
      </div>
    </main>
  );
}
