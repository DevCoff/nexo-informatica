FROM php:8.3.38-apache-bookworm
RUN docker-php-ext-install pdo_mysql
COPY banco/ /var/www/banco/
COPY src/ /var/www/src/
COPY public/ /var/www/html/
RUN a2enmod headers \
    && printf "ServerName localhost\nServerTokens Prod\nServerSignature Off\nDirectoryIndex index.php index.html\n<Directory /var/www/html>\n    Options -Indexes\n</Directory>\nHeader always set X-Content-Type-Options \"nosniff\"\nHeader always set X-Frame-Options \"DENY\"\nHeader always set Referrer-Policy \"strict-origin-when-cross-origin\"\nHeader always set Permissions-Policy \"camera=(), microphone=(), geolocation=(), payment=()\"\nHeader always set Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'\"\n<Files \"offline.html\">\n    Header always set Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'\"\n</Files>\n<FilesMatch \"^(sw\\.js|manifest\\.webmanifest)$\">\n    Header set Cache-Control \"no-cache, must-revalidate\"\n</FilesMatch>\n" > /etc/apache2/conf-enabled/nexo.conf \
    && printf "display_errors = Off\nlog_errors = On\nexpose_php = Off\n" > /usr/local/etc/php/conf.d/nexo.ini
CMD ["sh", "-c", "PORT=\"${PORT:-80}\"; sed -ri \"s/^Listen .*/Listen 0.0.0.0:${PORT}/\" /etc/apache2/ports.conf && sed -ri \"s/<VirtualHost [*]:[0-9]+>/<VirtualHost *:${PORT}>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
