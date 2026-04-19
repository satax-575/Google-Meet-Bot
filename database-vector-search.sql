-- Function for vector similarity search on transcript chunks
CREATE OR REPLACE FUNCTION search_transcript_chunks(
  session_id_param UUID,
  query_embedding VECTOR(1536),
  match_limit INT DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  text TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    tc.id,
    tc.text,
    tc.metadata,
    1 - (tc.embedding <=> query_embedding) AS similarity
  FROM transcript_chunks tc
  WHERE tc.session_id = session_id_param
    AND tc.embedding IS NOT NULL
  ORDER BY tc.embedding <=> query_embedding
  LIMIT match_limit;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION search_transcript_chunks TO authenticated;
GRANT EXECUTE ON FUNCTION search_transcript_chunks TO anon;
