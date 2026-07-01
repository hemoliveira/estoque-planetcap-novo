import re
import os

input_path = r"C:\Users\hemoliveira\Documents\temp\workspace\estoque-novo\planetcap3 20260623 0823.sql"
output_path = r"C:\Users\hemoliveira\Documents\temp\workspace\estoque-novo\planetcap3_postgres.sql"

def split_top_level_commas(text):
    parts = []
    current = []
    depth = 0
    in_string = False
    string_char = None
    
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        if in_string:
            if c == string_char:
                if i + 1 < n and text[i+1] == string_char:
                    current.append(c)
                    current.append(text[i+1])
                    i += 2
                    continue
                else:
                    in_string = False
            current.append(c)
        else:
            if c in ("'", '"'):
                in_string = True
                string_char = c
                current.append(c)
            elif c == '(':
                depth += 1
                current.append(c)
            elif c == ')':
                depth -= 1
                current.append(c)
            elif c == ',' and depth == 0:
                parts.append("".join(current))
                current = []
            else:
                current.append(c)
        i += 1
        
    if current:
        parts.append("".join(current))
        
    return parts

def process_line(line):
    # Keep track of single quotes to avoid replacing backticks inside strings
    out = []
    in_str = False
    in_backtick = False
    backtick_buf = []
    
    i = 0
    n = len(line)
    while i < n:
        c = line[i]
        if in_str:
            # Check for escape \'
            if c == '\\':
                if i + 1 < n:
                    next_c = line[i+1]
                    if next_c == "'":
                        out.append("''")
                        i += 2
                        continue
                    elif next_c == "\\":
                        out.append("\\")
                        i += 2
                        continue
            if c == "'":
                in_str = False
                out.append(c)
            else:
                out.append(c)
        else:
            if c == "'":
                in_str = True
                out.append(c)
            elif c == '`':
                if in_backtick:
                    # Close backtick. Lowercase identifier and wrap in double quotes.
                    ident = "".join(backtick_buf).lower()
                    out.append(f'"{ident}"')
                    in_backtick = False
                    backtick_buf = []
                else:
                    in_backtick = True
            else:
                if in_backtick:
                    backtick_buf.append(c)
                else:
                    out.append(c)
        i += 1
        
    return "".join(out)

def convert_create_table(lines):
    full_text = "".join(lines)
    
    # Extract the table name
    table_match = re.search(r'CREATE TABLE (?:IF NOT EXISTS )?"([^"]+)"', full_text, re.IGNORECASE)
    if not table_match:
        return full_text
    table_name = table_match.group(1)
    
    start_idx = full_text.find('(')
    end_idx = full_text.rfind(')')
    if start_idx == -1 or end_idx == -1:
        return full_text
    
    body = full_text[start_idx+1:end_idx]
    body_lines = split_top_level_commas(body)
    
    new_body_lines = []
    indexes_to_create = []
    
    for line in body_lines:
        line_str = line.strip()
        if not line_str:
            continue
            
        # Convert type and keywords
        # 1. AUTO_INCREMENT
        if "auto_increment" in line_str.lower():
            line_str = re.sub(r'int\(\d+\)\s+(?:unsigned\s+)?(?:not\s+null\s+)?auto_increment', 'SERIAL NOT NULL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'int\s+(?:unsigned\s+)?(?:not\s+null\s+)?auto_increment', 'SERIAL NOT NULL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'int\(\d+\)\s+(?:unsigned\s+)?auto_increment', 'SERIAL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'int\s+(?:unsigned\s+)?auto_increment', 'SERIAL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'bigint\(\d+\)\s+(?:unsigned\s+)?(?:not\s+null\s+)?auto_increment', 'BIGSERIAL NOT NULL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'bigint\s+(?:unsigned\s+)?(?:not\s+null\s+)?auto_increment', 'BIGSERIAL NOT NULL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'bigint\(\d+\)\s+(?:unsigned\s+)?auto_increment', 'BIGSERIAL', line_str, flags=re.IGNORECASE)
            line_str = re.sub(r'bigint\s+(?:unsigned\s+)?auto_increment', 'BIGSERIAL', line_str, flags=re.IGNORECASE)
            
        # 2. Convert standard types
        line_str = re.sub(r'\bint\(\d+\)(?:\s+unsigned)?\b', 'integer', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\bint\b(?:\s+unsigned)?', 'integer', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\bbigint\(\d+\)(?:\s+unsigned)?\b', 'bigint', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\bbigint\b(?:\s+unsigned)?', 'bigint', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\btinyint\(\d+\)(?:\s+unsigned)?\b', 'smallint', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\btinyint\b(?:\s+unsigned)?', 'smallint', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\bdouble\b', 'double precision', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\blongtext\b', 'text', line_str, flags=re.IGNORECASE)
        line_str = re.sub(r'\bdatetime\b', 'timestamp', line_str, flags=re.IGNORECASE)
        
        # 3. Keys and Indexes
        # Check if it is a UNIQUE KEY
        unique_match = re.match(r'UNIQUE KEY\s+"([^"]+)"\s+\((.+)\)(?:\s+using\s+\w+)?', line_str, re.IGNORECASE)
        if unique_match:
            idx_name = unique_match.group(1)
            idx_cols = unique_match.group(2)
            new_body_lines.append(f'CONSTRAINT "{idx_name}" UNIQUE ({idx_cols})')
            continue
            
        # Check if it is a standard KEY (non-unique index)
        key_match = re.match(r'KEY\s+"([^"]+)"\s+\((.+)\)(?:\s+using\s+\w+)?', line_str, re.IGNORECASE)
        if key_match:
            idx_name = key_match.group(1)
            idx_cols = key_match.group(2)
            indexes_to_create.append(f'CREATE INDEX "{table_name}_{idx_name}" ON "{table_name}" ({idx_cols});')
            continue
            
        new_body_lines.append(line_str)
        
    new_body = ",\n  ".join(new_body_lines)
    new_ddl = f'CREATE TABLE IF NOT EXISTS "{table_name}" (\n  {new_body}\n);\n'
    
    if indexes_to_create:
        new_ddl += "\n" + "\n".join(indexes_to_create) + "\n"
        
    return new_ddl

def fix_double_encoding(s):
    try:
        raw_bytes = s.encode('cp1252')
        return raw_bytes.decode('utf-8')
    except Exception:
        try:
            raw_bytes = s.encode('latin-1')
            return raw_bytes.decode('utf-8')
        except Exception:
            return s

def main():
    print("Starting conversion...")
    
    with open(input_path, 'r', encoding='utf-8', errors='ignore') as infile, \
         open(output_path, 'w', encoding='utf-8') as outfile:
         
        # Write PostgreSQL headers
        outfile.write("-- Converted from MySQL to PostgreSQL\n")
        outfile.write("SET statement_timeout = 0;\n")
        outfile.write("SET lock_timeout = 0;\n")
        outfile.write("SET idle_in_transaction_session_timeout = 0;\n")
        outfile.write("SET client_encoding = 'UTF8';\n")
        outfile.write("SET standard_conforming_strings = on;\n")
        outfile.write("SET check_function_bodies = false;\n")
        outfile.write("SET client_min_messages = warning;\n")
        outfile.write("SET row_security = off;\n")
        outfile.write("SET session_replication_role = 'replica';\n\n")
        
        inside_create = False
        create_lines = []
        
        line_count = 0
        for line in infile:
            line_count += 1
            if line_count % 50000 == 0:
                print(f"Processed {line_count} lines...")
                
            # Skip MySQL comments and settings
            if line.startswith("/*!") or line.strip().startswith("/*!"):
                continue
            if line.startswith("CREATE DATABASE") or line.startswith("USE "):
                continue
                
            # Fix double encoding first
            line_fixed = fix_double_encoding(line)
            # Pre-process line (converts backticks and escapes)
            processed_line = process_line(line_fixed)
            
            if not inside_create:
                if "CREATE TABLE" in processed_line:
                    inside_create = True
                    create_lines = [processed_line]
                else:
                    outfile.write(processed_line)
            else:
                create_lines.append(processed_line)
                if ");" in processed_line or ") ENGINE=" in processed_line:
                    inside_create = False
                    converted_ddl = convert_create_table(create_lines)
                    outfile.write(converted_ddl)
                    create_lines = []
                    
        # Restore normal constraint checking
        outfile.write("\nSET session_replication_role = 'origin';\n")
        
    print(f"Conversion complete! Converted file saved to: {output_path}")

if __name__ == "__main__":
    main()
