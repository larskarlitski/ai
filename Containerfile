FROM fedora-minimal:42

RUN dnf install -y nodejs jq bubblewrap && dnf clean all

COPY ./providers /usr/local/libexec/ai/providers
COPY ./bin /usr/local/libexec/ai/bin

RUN ln -s /usr/local/libexec/ai/bin/ai /usr/local/bin/ai
