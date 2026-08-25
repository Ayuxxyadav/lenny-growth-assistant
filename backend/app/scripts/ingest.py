import os
import uuid
import yaml
import logging
from pathlib import Path
from typing import List, Dict, Any, Tuple

from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams, PointStruct
from sentence_transformers import SentenceTransformer
from langchain_text_splitters import RecursiveCharacterTextSplitter
from tqdm import tqdm

logging.basicConfig(level=logging.INFO)

# CONFIGURATIONS & CLIENT INITIALIZATION
DATA_DIR = Path("./episodes")
QDRANT_STORAGE_PATH = "./data/qdrant_storage"
COLLECTION_NAME = "lenny_transcripts"
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
VECTOR_SIZE = 384
CHUNK_SIZE = 1500
CHUNK_OVERLAP = 250

logging.info(f"Loading embedding model: {EMBEDDING_MODEL}...")
embedder = SentenceTransformer(EMBEDDING_MODEL)
qdrant_client = QdrantClient(path=QDRANT_STORAGE_PATH)

text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHUNK_SIZE,
    chunk_overlap=CHUNK_OVERLAP,
    separators=["\n\n", "\n", ". ", " "]
)


# TRANSCRIPT PARSING & CHUNKING
def parse_markdown_transcript(file_path: Path) -> Tuple[Dict[str, Any], str]:
    try:
        content = file_path.read_text(encoding="utf-8")
        parts = content.split("---")
        if len(parts) >= 3:
            metadata = yaml.safe_load(parts[1]) or {}
            transcript_body = "---".join(parts[2:]).strip()
            return metadata, transcript_body
        return {}, content.strip()
    except Exception as e:
        logging.error(f"Failed to parse transcript {file_path}: {e}")
        return {}, ""


def ensure_qdrant_collection():
    if qdrant_client.collection_exists(COLLECTION_NAME):
        qdrant_client.delete_collection(COLLECTION_NAME)
    
    qdrant_client.create_collection(
        collection_name=COLLECTION_NAME,
        vectors_config=VectorParams(size=VECTOR_SIZE, distance=Distance.COSINE)
    )
    logging.info(f"Initialized fresh Qdrant collection: '{COLLECTION_NAME}'")


# INGESTION PIPELINE

def run_ingestion_pipeline():
    ensure_qdrant_collection()

    transcript_files = list(DATA_DIR.glob("**/transcript.md"))
    if not transcript_files:
        transcript_files = list(DATA_DIR.glob("**/*.md"))

    if not transcript_files:
        logging.warning(f"No transcripts found in '{DATA_DIR.resolve()}'. Please add markdown files.")
        return 0

    logging.info(f"Found {len(transcript_files)} transcript files to process.")
    
    all_points: List[PointStruct] = []
    point_counter = 1

    for file_path in tqdm(transcript_files, desc="Parsing Transcripts"):
        metadata, raw_text = parse_markdown_transcript(file_path)
        if not raw_text:
            continue

        # Extract structured episode metadata
        guest_name = metadata.get("guest") or file_path.parent.name.replace("-", " ").title()
        episode_title = metadata.get("title") or f"Conversation with {guest_name}"
        youtube_link = metadata.get("youtube_url", "")
        publish_date = str(metadata.get("publish_date", ""))
        video_id = metadata.get("video_id", "")

        chunks = text_splitter.split_text(raw_text)
        if not chunks:
            continue

        embeddings = embedder.encode(chunks, show_progress_bar=False)

        for idx, (chunk, vector) in enumerate(zip(chunks, embeddings)):
            payload = {
                "text": chunk,
                "chunk_index": idx,
                "guest": guest_name,
                "title": episode_title,
                "youtube_url": youtube_link,
                "publish_date": publish_date,
                "video_id": video_id,
                "source": str(file_path.name)
            }
            
            all_points.append(
                PointStruct(
                    id=point_counter,
                    vector=vector.tolist(),
                    payload=payload
                )
            )
            point_counter += 1

    logging.info(f"Uploading {len(all_points)} vectorized chunks to Qdrant...")
    batch_size = 128
    for i in tqdm(range(0, len(all_points), batch_size), desc="Upserting to Qdrant"):
        qdrant_client.upsert(
            collection_name=COLLECTION_NAME,
            points=all_points[i:i + batch_size]
        )

    logging.info(f"Ingestion finished successfully. Total indexed chunks: {len(all_points)}")
    return len(all_points)


if __name__ == "__main__":
    run_ingestion_pipeline()