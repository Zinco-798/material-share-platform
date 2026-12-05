package com.ouya.share.mapper;

import com.ouya.share.domain.User;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface UserMapper {

    @Select("SELECT id, username, password_hash, real_name, role, status, created_at "
          + "FROM sys_user WHERE username = #{username}")
    User findByUsername(@Param("username") String username);

    @Select("SELECT id, username, password_hash, real_name, role, status, created_at "
          + "FROM sys_user WHERE id = #{id}")
    User findById(@Param("id") Long id);

    @Insert("INSERT INTO sys_user (username, password_hash, real_name, role, status, created_at) "
          + "VALUES (#{username}, #{passwordHash}, #{realName}, #{role}, 1, NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(User user);

    @Select("SELECT COUNT(*) FROM sys_user")
    int count();
}
