# Backup container: Postgres client and server tools (for the test restore),
# the AWS CLI for off-site copies, and GNU tar for the documents archive.
# Keep the major version equal to the postgres service in docker-compose.yml.
FROM postgres:16-alpine

RUN apk add --no-cache aws-cli tar

COPY backup.sh /usr/local/bin/backup.sh
RUN chmod 755 /usr/local/bin/backup.sh

ENTRYPOINT ["backup.sh"]
CMD ["loop"]
