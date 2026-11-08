FROM php:8.5-fpm-alpine@sha256:4c2818074ec49f6abe46620f3965e0cb75bc3a5f2b417edd1aacaba6f091c40e
RUN docker-php-ext-install pdo_mysql && \
    addgroup -g 1000 stage && adduser -D -u 1000 -G stage stage
WORKDIR /var/www/api
COPY staging.ini /usr/local/etc/php/conf.d/zz-staging.ini
COPY staging.conf /usr/local/etc/php-fpm.d/zz-staging.conf
