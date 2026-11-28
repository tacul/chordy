-- Datos para agrupar en "Explorar" (homelab): pais del artista (ISO 3166, ej. AR), idioma de la
-- letra (ISO 639-1, ej. es) y año de la primera edicion de la cancion.
ALTER TABLE songs ADD COLUMN country TEXT;
ALTER TABLE songs ADD COLUMN language TEXT;
ALTER TABLE songs ADD COLUMN year INTEGER;
