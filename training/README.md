# Learning versus training
MITRA reuses approved corrections as reference examples (retrieval/in-context learning). It does not update model weights automatically. Export reviewed examples from /admin as JSONL; do not commit them to GitHub. Keep a separate held-out evaluation set and remove sensitive data. 

## Customize the local model without training
From the project directory: `ollama create mitra-custom -f training/Modelfile`, then in PowerShell `$env:MITRA_MODEL='mitra-custom'` and `python app.py`. This changes the system prompt and settings only.

## Actual fine-tuning (advanced)
Use a GPU environment with enough VRAM and a compatible Qwen2.5-3B-Instruct training checkpoint. Split reviewed examples into train and evaluation sets; format them with the model's chat template. Train a LoRA adapter with Hugging Face Transformers/PEFT and compare it to the original on held-out questions. Export a compatible adapter and load it using Ollama's ADAPTER directive, or merge and convert to a supported GGUF. The 4 GB laptop GPU is not recommended for this training; use a suitable cloud GPU. See https://huggingface.co/docs/peft/ and https://docs.ollama.com/modelfile. No training job has been run or verified in this project.
