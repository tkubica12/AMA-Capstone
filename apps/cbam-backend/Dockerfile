FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_PYTHON_DOWNLOADS=never PATH="/app/.venv/bin:$PATH"
RUN apt-get update -qq \
    && apt-get install -y --no-install-recommends ca-certificates curl unixodbc libgssapi-krb5-2 \
    && curl -fsSLo /tmp/packages-microsoft-prod.deb https://packages.microsoft.com/config/debian/12/packages-microsoft-prod.deb \
    && dpkg -i /tmp/packages-microsoft-prod.deb \
    && apt-get update -qq \
    && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 \
    && rm /tmp/packages-microsoft-prod.deb \
    && rm -rf /var/lib/apt/lists/*
RUN python -m pip install --no-cache-dir --index-url https://packagefeedproxy.microsoft.io/pypi/simple/ uv==0.12.9
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY carbon_harbor ./carbon_harbor
COPY public ./public
RUN useradd --uid 10001 --create-home harbor && mkdir var && chown harbor:harbor var
USER harbor
EXPOSE 8080
CMD ["python", "-m", "carbon_harbor"]
