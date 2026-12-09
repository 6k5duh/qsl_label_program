# NAS의 Cloudlog에서 라벨 가져오기

QSL Press를 인쇄할 PC에서 실행하면 NAS의 MySQL 또는 MariaDB에 저장된 교신을 조회할 수 있습니다. Cloudlog에 저장된 스테이션을 하나 선택하고 UTC 시작일과 종료일을 지정합니다. 원본 교신과 QSL 발송 상태는 변경하지 않습니다.

## 처음 한 번 준비하기

1. 이 저장소의 ZIP을 내려받아 압축을 풀고, PC에 Python 3.10 이상을 설치합니다.
2. 압축을 푼 폴더에서 터미널을 열어 `python -m pip install -r requirements-cloudlog.txt`를 실행합니다. Windows에서 Python 실행 명령이 `py`라면 아래 예제의 `python`도 `py`로 바꾸세요.
3. NAS의 DB 관리 화면에서 읽기 전용 사용자를 준비합니다. 기본값은 DB 이름 `cloudlog`, 계정 `qsl_reader`입니다. 이 계정에 교신 테이블 `TABLE_HRD_CONTACTS_V01`과 스테이션 테이블 `station_profile`의 **SELECT** 권한을 부여합니다. DB 이름과 테이블의 대소문자는 NAS의 실제 설정을 따르세요.

## PC에서 NAS 연결하기

**SSH 터널을 사용할 때** NAS에 SSH로 접속할 수 있고 NAS에서 DB에 접근할 수 있다면, PC 터미널에서 다음 명령을 실행하고 창을 열어 두세요. `NAS_USER`와 `nas.example.net`은 본인의 SSH 사용자와 NAS 주소로 바꿉니다. 명령 중 두 번째 `127.0.0.1`과 `3306`은 **NAS에서 본 DB 주소와 포트**입니다. Docker DB의 포트를 NAS의 3307번에 연결했다면 마지막 3306을 3307로 바꾸세요.

```shell
ssh -N -L 127.0.0.1:13306:127.0.0.1:3306 NAS_USER@nas.example.net
```

프로그램 폴더에서 두 번째 터미널을 열어 실행합니다. 다음은 Windows PowerShell 예제입니다.

```powershell
$env:CLOUDLOG_DB_HOST = "127.0.0.1"
$env:CLOUDLOG_DB_PORT = "13306"
$env:CLOUDLOG_DB_NAME = "cloudlog"
$env:CLOUDLOG_DB_USER = "qsl_reader"
python cloudlog.py
```

macOS 또는 Linux의 터미널에서는 아래처럼 실행할 수 있습니다.

```sh
CLOUDLOG_DB_HOST=127.0.0.1 CLOUDLOG_DB_PORT=13306 CLOUDLOG_DB_NAME=cloudlog CLOUDLOG_DB_USER=qsl_reader python3 cloudlog.py
```

**TLS로 직접 연결할 때** SSH 터널 대신 위의 DB 호스트를 인증서에 적힌 NAS 호스트 이름으로, 포트를 실제 DB 포트로 설정합니다. 사설 CA를 쓰면 `CLOUDLOG_DB_SSL_CA`에 PC의 CA 인증서 PEM 파일 경로를 지정하세요. 외부 DB 호스트 연결은 TLS와 호스트 이름을 검증합니다. 공유기에서 DB 포트를 인터넷에 공개할 필요는 없습니다.

## 교신 조회와 인쇄

1. 프로그램이 물으면 **DB 계정의 암호**를 입력합니다. 입력 문자는 표시되지 않습니다.
2. 인쇄할 PC의 브라우저에서 **http://127.0.0.1:8765/** 를 엽니다. 포트가 사용 중이면 `python cloudlog.py --port 8766`으로 실행하고 터미널에 표시된 주소를 여세요.
3. **Cloudlog에서 가져오기**를 누른 뒤 스테이션과 UTC 날짜 범위를 선택합니다. 종료일 자정부터 그날 마지막 교신까지 포함합니다. 한 번에 5,000건을 초과하면 기간을 나눠 조회하세요.
4. 미리보기에서 호출부호와 UTC 시각을 확인하고 용지 모델을 선택합니다. 3105는 21건, 3106은 24건씩 인쇄할 수 있으며 부족한 교신은 다음 조회나 ADIF 파일에서 추가할 수 있습니다. 작업 후 프로그램과 SSH 터널은 각 터미널에서 Ctrl+C로 종료합니다.

## 설치별 설정

| 환경 변수 | 용도 |
| --- | --- |
| CLOUDLOG_CONTACTS_TABLE | Cloudlog의 실제 교신 테이블 이름. 기본 TABLE_HRD_CONTACTS_V01 |
| CLOUDLOG_STATIONS_TABLE | 스테이션 테이블 이름. 기본 station_profile |
| CLOUDLOG_USER_ID | 여러 사용자의 스테이션이 있는 설치에서 사용할 본인의 숫자 사용자 ID |
| CLOUDLOG_DB_SSL_CA | 사설 CA PEM 파일 경로 |
| CLOUDLOG_DB_PASSWORD | 서비스 실행 시 선택적으로 사용하는 암호. 대화형 실행은 암호 입력창 사용 |

연결 오류가 나면 NAS에서 사용하는 DB 포트, DB 계정의 접속 허용 호스트와 SELECT 권한, SSH 터널 또는 TLS 인증서를 확인하세요. 오래된 Cloudlog에서 필수 열이 없으면 화면에 호환성 오류를 표시합니다. 이 경우에도 Cloudlog에서 내보낸 ADIF 파일로 인쇄할 수 있습니다.

Cloudlog의 교신 테이블과 스테이션을 station_id로 연결하고, COL_TIME_ON을 UTC로 읽으며, COL_FREQ는 Hz에서 MHz로 변환합니다. [참고한 Cloudlog 소스](https://github.com/magicbug/Cloudlog/tree/7f8f83b)
