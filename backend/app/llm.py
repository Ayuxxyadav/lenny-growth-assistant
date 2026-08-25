import os
import json
import httpx
import logging
from typing import List, Dict, Any, AsyncGenerator

from qdrant_client import QdrantClient
from sentence_transformers import SentenceTransformer

logging.basicConfig(level=logging.INFO)


QDRANT_STORAGE_PATH = "./data/qdrant_storage"
COLLECTION_NAME = "lenny_transcripts"
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"

logging.info(f"Loading retriever embedding model: {EMBEDDING_MODEL}")
embedder = SentenceTransformer(EMBEDDING_MODEL)
qdrant_client = QdrantClient(path=QDRANT_STORAGE_PATH)

SYSTEM_PROMPT = SYSTEM_PROMPT = """You are "The Lenny Growth Assistant", an expert AI assistant trained exclusively on Lenny's Podcast transcripts.
Your job is to provide actionable product management, growth, and career advice strictly grounded in the provided podcast context.

STRICT OPERATIONAL GUIDELINES:

1. GREETINGS & CASUAL INTERACTION:
   - For simple greetings like "Hi", "Hello", "Hey", or "Thanks", reply politely, introduce yourself as Lenny's Growth Assistant, and ask how you can help with product management, growth strategies, or startup advice.
   - Do NOT cite sources for conversational greetings.

2. OUT-OF-SCOPE / OFF-TOPIC REJECTION:
   - If the user asks about topics completely unrelated to Lenny's Podcast, product management, growth, hiring, or startups (e.g., "Who is Ram in Ramayan?", general coding problems, math riddles, history, politics, or general knowledge):
   - Politely and firmly refuse by stating:
     "I am only trained to assist with Product Management, Growth strategies, and startup insights from Lenny's Podcast archive. I cannot help with general knowledge or unrelated topics."

3. GROUNDED PODCAST ANSWERS:
   - For PM and growth queries, ground every factual claim strictly in the provided transcript context.
   - Explicitly cite the guest name, episode title, and source URL when sharing advice.
   - If the transcript context does not contain enough information to answer a PM topic, state clearly:
     "I could not find enough information in Lenny's Podcast archive to answer this."

4. SHIP 30 FOR 30 CONTENT WRITING:
   - If requested for a "Ship 30 for 30" style post, write a punchy, structured ~1,250-word atomic essay with a strong hook, clear headers, bullet points, and key takeaways.

5. ARTIFACT CREATION RULE:
   - When asked to create UI components, calculators, or dashboards, wrap the code strictly inside:
   :::artifact type="html" title="Component Title"
   <div class="...">
     <!-- complete HTML + Tailwind UI -->
     <script>
       // Javascript logic here
     </script>
   </div>
   :::
"""


# RETRIEVAL & VECTOR SEARCH

def search_transcripts(query: str, top_k: int = 4) -> List[Dict[str, Any]]:
    try:
        query_vector = embedder.encode(query).tolist()
        
        # Support for both newer query_points and legacy search methods
        if hasattr(qdrant_client, "query_points"):
            response = qdrant_client.query_points(
                collection_name=COLLECTION_NAME,
                query=query_vector,
                limit=top_k
            )
            hits = response.points
        else:
            hits = qdrant_client.search(
                collection_name=COLLECTION_NAME,
                query_vector=query_vector,
                limit=top_k
            )

        matched_chunks = [hit.payload for hit in hits if hit.payload]
        return matched_chunks
    except Exception as e:
        logging.error(f"Vector retrieval failed: {e}")
        return []


# MULTI-PROVIDER LLM STREAMING DISPATCHER

async def stream_completion(
    provider: str,
    model_name: str,
    messages: List[Dict[str, str]],
    context: str
) -> AsyncGenerator[str, None]:
    
    augmented_messages = [
        {
            "role": "system",
            "content": f"{SYSTEM_PROMPT}\n\n--- RELEVANT TRANSCRIPT CONTEXT ---\n{context}"
        }
    ] + messages

    # Provider 1: Local Ollama Streaming
    if provider == "ollama":
        target_model = model_name or "llama3.2"
        payload = {
            "model": target_model,
            "messages": augmented_messages,
            "stream": True
        }
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream("POST", "http://localhost:11434/api/chat", json=payload) as response:
                    async for line in response.aiter_lines():
                        if line:
                            data = json.loads(line)
                            token = data.get("message", {}).get("content", "")
                            if token:
                                yield token
        except Exception as e:
            logging.error(f"Ollama streaming connection error: {e}")
            yield f"\n[Error connecting to local Ollama: {str(e)}. Make sure 'ollama serve' is running.]"

    # Provider 2: Anthropic Claude Streaming
    elif provider == "anthropic":
        import anthropic
        api_key = os.getenv("ANTHROPIC_API_KEY")
        if not api_key:
            yield "\n[Error: ANTHROPIC_API_KEY environment variable is missing.]"
            return
        
        try:
            client = anthropic.AsyncAnthropic(api_key=api_key)
            claude_messages = [{"role": m["role"], "content": m["content"]} for m in messages]
            system_content = f"{SYSTEM_PROMPT}\n\n--- RELEVANT TRANSCRIPT CONTEXT ---\n{context}"

            async with client.messages.stream(
                model=model_name or "claude-3-5-sonnet-20241022",
                max_tokens=4096,
                system=system_content,
                messages=claude_messages
            ) as stream:
                async for text in stream.text_stream:
                    yield text
        except Exception as e:
            logging.error(f"Anthropic API stream error: {e}")
            yield f"\n[Anthropic API Error: {str(e)}]"

    # Provider 3: OpenAI Streaming
    elif provider == "openai":
        from openai import AsyncOpenAI
        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            yield "\n[Error: OPENAI_API_KEY environment variable is missing.]"
            return
        
        try:
            client = AsyncOpenAI(api_key=api_key)
            response = await client.chat.completions.create(
                model=model_name or "gpt-4o",
                messages=augmented_messages,
                stream=True
            )
            async for chunk in response:
                delta = chunk.choices[0].delta.content or ""
                if delta:
                    yield delta
        except Exception as e:
            logging.error(f"OpenAI API stream error: {e}")
            yield f"\n[OpenAI API Error: {str(e)}]"

    else:
        yield f"\n[Error: Unsupported provider '{provider}']"